/** The pool as a scan root, plus the MENTRO_SOURCES mounts. */

import fs from "node:fs";
import path from "node:path";
import { ulid } from "ulid";
import { AppDataSource } from "../db/data-source";
import { Source } from "../db/entities";
import { runSourceScan } from "../pipeline/scan";
import { invalidateDirMeta, poolRoot } from "./pool-paths";
import { publish } from "../lib/bus";
import type { WorkerClient } from "../worker/client";

const sourceRepo = () => AppDataSource.getRepository(Source);

async function ensureSource(rootPath: string): Promise<Source> {
  const existing = await sourceRepo().findOneBy({ rootPath });
  if (existing) return existing;
  return sourceRepo().save({ id: ulid(), rootPath });
}

/** The asset pool as a scan root. There is exactly one: every stored
 *  path is relative to it (poolRoot), it is where uploads go, and its
 *  directories are the library's groups. Extra roots come from
 *  MENTRO_SOURCES alone — the browser cannot mount a directory. */
export async function ensurePoolSource(): Promise<Source> {
  const root = path.resolve(poolRoot());
  if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true });
  return ensureSource(root);
}

/** Manual refresh of the pool. The scan itself runs in the background
 *  and reports through the usual `scan.finished` event. The cached
 *  `.mentro.json` of every directory is dropped first, so a hand-edited
 *  permission file is picked up even when no file event fired. */
export async function rescanPool(worker: WorkerClient): Promise<void> {
  const pool = await ensurePoolSource();
  invalidateDirMeta();
  void runSourceScan(pool, worker)
    .then((outcome) =>
      publish({ event: "scan.finished", sourceId: pool.id, ...outcome }),
    )
    .catch((err) =>
      console.error(`[pool] rescan of ${pool.rootPath} failed:`, err),
    );
}

/** MENTRO_SOURCES (comma-separated) mounts, idempotent, watched and
 *  scanned in the background at boot. */
export async function mountEnvSources(worker: WorkerClient): Promise<void> {
  const raw = process.env.MENTRO_SOURCES ?? "";
  for (const entry of raw.split(/[,，]/)) {
    const dir = entry.trim();
    if (!dir) continue;
    const abs = path.resolve(dir);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      console.warn(`[pool] MENTRO_SOURCES entry is not a directory: ${abs}`);
      continue;
    }
    const source = await ensureSource(abs);
    // Fresh sources must be watched too — the boot loop in index.ts only
    // covers sources already in the DB when it ran.
    worker
      .watch(source.id, source.rootPath)
      .then(() => console.log(`[watch] watching ${source.rootPath}`))
      .catch((err) => console.warn(`[watch] failed ${source.rootPath}:`, err));
    void runSourceScan(source, worker)
      .then((o) => console.log(`[pool] mounted ${abs}: ${JSON.stringify(o)}`))
      .catch((err) => console.error(`[pool] mount scan ${abs} failed:`, err));
  }
}
