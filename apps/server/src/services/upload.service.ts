/** Upload domain: multipart intake into the pool, duplicate-name
 *  policy, archive unpacking via the worker, and the group/uploader
 *  metadata handoff consumed by the follow-up pool scan. */

import fs from "node:fs";
import path from "node:path";
import { ulid } from "ulid";
import { create } from "@bufbuild/protobuf";
import { UnpackRequestSchema } from "@mentro/protocol";
import type { Source } from "../db/entities";
import { findAssetByFileNameInGroup } from "../repositories/asset.repository";
import { poolAbs } from "../storage/pool-paths";
import { runSourceScan } from "../pipeline/scan";
import { publish } from "../lib/bus";
import type { WorkerClient } from "../worker/client";
import { ServiceError } from "../lib/errors";

/** Extensions the worker can unpack (keep in sync with worker unpack.rs). */
const ARCHIVE_EXTS = new Set([
  "zip",
  "tar",
  "gz",
  "bz2",
  "xz",
  "tgz",
  "tbz2",
  "txz",
  "7z",
  "rar",
]);

function safeName(name: string): string {
  const base = path.basename(name).replaceAll(/[/\\]/g, "_");
  return base.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(-120) || "file";
}

/** Value of a non-file multipart field as seen on a file part.
 *  @fastify/multipart hands every parsed field over wrapped in a
 *  descriptor (`{ value, … }`), or as an array of those when the name
 *  repeats — a plain string never appears there. Fields only show up on
 *  parts parsed AFTER them, so clients must send them before the files. */
export function fieldValue(
  fields: Record<string, unknown> | undefined,
  name: string,
): string | undefined {
  const raw = fields?.[name];
  const first: unknown = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first === "string") return first;
  if (first && typeof first === "object" && "value" in first) {
    const value = (first as { value: unknown }).value;
    if (typeof value === "string") return value;
    // a part sent with a JSON content type arrives already parsed
    return value === undefined ? undefined : JSON.stringify(value);
  }
  return undefined;
}

export interface UploadOutcome {
  name: string;
  storedPath: string;
  unpackedFiles: number;
  unpackedBytes: number;
  unpackError?: string;
}

// --- upload metadata handoff (path -> group/uploader), consumed by the
// pool scan right after the same request writes the files. ---

interface PendingMeta {
  pathPrefix: string;
  uploader: string | null;
}

let pendingMetas: PendingMeta[] = [];

function setPendingUpload(storedPath: string, uploader: string | null): void {
  pendingMetas.push({ pathPrefix: storedPath, uploader });
}

function takePendingMeta(): PendingMeta[] {
  const taken = pendingMetas;
  pendingMetas = [];
  return taken;
}

export interface IncomingFile {
  filename: string;
  file: NodeJS.ReadableStream;
  /** Multipart fields accumulated before this part (meta may ride on
   *  any part when clients append files first). */
  fields?: Record<string, unknown>;
}

/** Store the files, unpack archives, kick the pool rescan. Throws
 *  ServiceError(409, "duplicate") — with the existing id attached —
 *  when a same-name file exists in the target group and the client did
 *  not confirm overwrite. */
export async function ingestUpload(
  deps: { worker: WorkerClient; poolSource: () => Promise<Source> },
  files: AsyncIterable<IncomingFile>,
  opts: {
    /** Pool-relative target directory ("" = root). */
    dir: string;
    uploader: string | null;
    overwrite: boolean;
    /** Browser-side lastModified per uploaded file, paired by order —
     *  restored onto the stored file so the scan records the ORIGINAL
     *  time instead of upload time. */
    mtimes?: Array<{ name: string; lastModified: number }>;
  },
): Promise<UploadOutcome[]> {
  const outcomes: UploadOutcome[] = [];
  let fileIndex = 0;
  let metaList = opts.mtimes ?? [];
  // Files live in the pool and nowhere else: <pool>/<dir>/<name>.
  let uploadRoot: string;
  try {
    uploadRoot = path.resolve(poolAbs(opts.dir));
  } catch {
    throw new ServiceError(400, "invalid target directory");
  }
  fs.mkdirSync(uploadRoot, { recursive: true });

  for await (const part of files) {
    // Late meta (files-first clients): the first part carrying it wins.
    const late = fieldValue(part.fields, "meta");
    if (metaList.length === 0 && late) {
      try {
        const parsed: unknown = JSON.parse(late);
        metaList = Array.isArray(parsed) ? parsed : [];
      } catch {
        metaList = [];
      }
    }
    const name = safeName(part.filename);

    // Duplicate-name check within the target group: refuse unless the
    // client explicitly confirmed overwrite (frontend asks the user).
    if (!opts.overwrite) {
      const existing = await findAssetByFileNameInGroup(name, opts.dir || null);
      if (existing) {
        const err = new ServiceError(409, "duplicate") as ServiceError & {
          fileName?: string;
          existingId?: string;
        };
        err.fileName = name;
        err.existingId = existing.id;
        throw err;
      }
    }

    const stored = path.join(uploadRoot, name);
    outcomes.push(await storePart(part.file, stored, name, deps));
    // Restore the original modification time (best-effort; ctime is not
    // exposed by browsers over multipart).
    const meta = metaList[fileIndex];
    if (meta && Number.isFinite(meta.lastModified) && meta.lastModified > 0) {
      try {
        const when = new Date(meta.lastModified);
        fs.utimesSync(stored, when, when);
      } catch {
        /* metadata is best-effort */
      }
    }
    fileIndex++;
    // Stamp group/uploader on the ingested asset once the pool scan
    // registers it (setPendingGroup is consumed by the scanner).
    setPendingUpload(stored, opts.uploader);
  }

  // Rescan the pool so stored/unpacked files get indexed.
  const pool = await deps.poolSource();
  void runSourceScan(pool, deps.worker, { pendingMeta: takePendingMeta() })
    .then((o) => publish({ event: "scan.finished", sourceId: pool.id, ...o }))
    .catch((err) => console.error("[upload] pool rescan failed:", err));

  return outcomes;
}

async function storePart(
  stream: NodeJS.ReadableStream,
  stored: string,
  name: string,
  deps: { worker: WorkerClient },
): Promise<UploadOutcome> {
  const out = fs.createWriteStream(stored);
  stream.pipe(out);
  await new Promise<void>((resolve, reject) => {
    out.on("finish", () => resolve());
    out.on("error", reject);
    stream.on("error", reject);
  });

  const outcome: UploadOutcome = {
    name,
    storedPath: stored,
    unpackedFiles: 0,
    unpackedBytes: 0,
  };

  const ext = path.extname(name).slice(1).toLowerCase();
  if (!ARCHIVE_EXTS.has(ext)) return outcome;

  // Unpack into the directory the archive was uploaded to, under a
  // unique name: <dir>/<ulid>-<stem>/ (so two archives never merge).
  const stem = name.slice(0, name.length - ext.length - 1) || "archive";
  const destDir = path.join(
    path.dirname(stored),
    `${ulid()}-${safeName(stem)}`,
  );
  const resp = await deps.worker.request({
    case: "unpack",
    value: create(UnpackRequestSchema, { path: stored, destDir }),
  });
  if (resp.ok && resp.result?.case === "unpackResult") {
    outcome.unpackedFiles = resp.result.value.filePaths.length;
    outcome.unpackedBytes = Number(resp.result.value.totalBytes);
  } else {
    outcome.unpackError = resp.error?.message ?? "unpack failed";
  }
  return outcome;
}
