/** Library API: group tree, file list, upload with group targeting. */

import { api, authedFetch, ApiError } from "./client";

export interface GroupNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  fileCount: number;
  visibility: "internal" | "public";
  children: GroupNode[];
}

export interface GroupTree {
  groups: GroupNode[];
  ungrouped: number;
}

export interface LibraryAsset {
  id: string;
  path: string;
  kind: string;
  sizeBytes: number;
  mtimeMs: number;
  mime: string | null;
  groupId: string | null;
  uploadedAt: string | null;
  uploadedBy: string | null;
  extractionStatus: string;
}

export function fetchGroups(): Promise<GroupTree> {
  return api<GroupTree>("/api/groups");
}

/** One group as a flat list shows it. */
export interface GroupRow {
  group: GroupNode;
  /** Levels below the top: 0 for a group at the root of the pool. */
  depth: number;
}

/** The whole tree as one list, children right after their parent — for
 *  dropdowns, which cannot show a hierarchy. */
export function flattenGroups(nodes: GroupNode[], depth = 0): GroupRow[] {
  return nodes.flatMap((group) => [
    { group, depth },
    ...flattenGroups(group.children ?? [], depth + 1),
  ]);
}

// --- picking groups, as a tree of checkboxes --------------------------------
//
// A picked directory is in the selection with everything inside it. A
// directory that is in the selection therefore stands for its whole
// subtree, one that is not stands for none of it — or for some, which is
// the dash. Nothing else is stored: a parent is read off its children.

/** Every directory from `id` down, `id` first — or null for an id the
 *  tree does not hold. */
function subtreeOf(id: string, nodes: GroupNode[]): GroupNode[] | null {
  for (const node of nodes) {
    if (node.id === id) {
      return [node, ...(subtreeOfChildren(node.children) ?? [])];
    }
    const below = subtreeOf(id, node.children ?? []);
    if (below) return below;
  }
  return null;
}

function subtreeOfChildren(nodes: GroupNode[]): GroupNode[] | null {
  return nodes.length > 0
    ? nodes.flatMap((n) => [n, ...(subtreeOfChildren(n.children) ?? [])])
    : null;
}

/** The path of directories from `id` up to the top, nearest first. */
function ancestorsOf(
  id: string,
  nodes: GroupNode[],
  trail: GroupNode[] = [],
): GroupNode[] | null {
  for (const node of nodes) {
    if (node.id === id) return trail;
    const below = ancestorsOf(id, node.children ?? [], [node, ...trail]);
    if (below) return below;
  }
  return null;
}

/** Pick or unpick a directory the way a tree of checkboxes works: it
 *  brings its whole subtree with it, on or off, and each ancestor ends
 *  up at what is picked below it — in the selection when all of it is,
 *  out when some or none is. An id the tree does not hold (the ungrouped
 *  files) is a plain checkbox. Answers a new set; `selected` is not
 *  changed. */
export function toggleGroupSelection(
  selected: ReadonlySet<string>,
  id: string,
  tree: GroupNode[],
): Set<string> {
  const next = new Set(selected);
  const subtree = subtreeOf(id, tree);
  if (!subtree) {
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }
  const ids = subtree.map((node) => node.id);
  if (selected.has(id)) {
    for (const d of ids) next.delete(d);
    // An ancestor that stood for its whole subtree no longer does.
    for (const ancestor of ancestorsOf(id, tree) ?? [])
      next.delete(ancestor.id);
    return next;
  }
  for (const d of ids) next.add(d);
  // …and an ancestor whose every child is now picked stands for its
  // whole subtree again — as does one above it, if the same holds.
  for (const ancestor of ancestorsOf(id, tree) ?? []) {
    const whole = (ancestor.children ?? []).every((child) =>
      next.has(child.id),
    );
    if (!whole) break;
    next.add(ancestor.id);
  }
  return next;
}

/** The directories that show the dash: not picked themselves, with
 *  something — not everything — inside them picked. */
export function partlyPickedDirectories(
  selected: ReadonlySet<string>,
  tree: GroupNode[],
): Set<string> {
  const partial = new Set<string>();
  const walk = (nodes: GroupNode[]): boolean => {
    // true: something in this subtree is picked
    let any = false;
    for (const node of nodes) {
      const below = walk(node.children ?? []);
      if (selected.has(node.id) || below) any = true;
      if (!selected.has(node.id) && below) partial.add(node.id);
    }
    return any;
  };
  walk(tree);
  return partial;
}

/** What to ask the server for: the picked directories that have no picked
 *  directory above them, in tree order — a directory's answer already
 *  covers everything inside it. Ids outside the tree (the ungrouped
 *  files) always count. */
export function pickedDirectories(
  selected: ReadonlySet<string>,
  tree: GroupNode[],
): string[] {
  const picked: string[] = [];
  const walk = (nodes: GroupNode[], underPicked: boolean): void => {
    for (const node of nodes) {
      const on = selected.has(node.id);
      if (on && !underPicked) picked.push(node.id);
      walk(node.children ?? [], underPicked || on);
    }
  };
  walk(tree, false);
  const known = new Set(flattenGroups(tree).map((row) => row.group.id));
  for (const id of selected) if (!known.has(id)) picked.push(id);
  return picked;
}

/** How much further in a nested group sits in a dropdown, per level.
 *  Repeated once per `GroupRow.depth` in front of the name: an `<option>`
 *  cannot be indented with styles, and ordinary spaces collapse —
 *  no-break spaces do not. */
export const GROUP_INDENT = "\u00A0\u00A0\u00A0\u00A0";

export function createGroup(
  name: string,
  parentId: string,
): Promise<{ group: GroupNode }> {
  return api("/api/groups", {
    method: "POST",
    body: JSON.stringify({ name, parentId: parentId || null }),
  });
}

/** A group's id is its path, with a slash in it for a nested one: the
 *  whole id is one path segment of the URL, or the server would look for
 *  a route it does not have. */
export function renameGroup(
  id: string,
  name: string,
): Promise<{ group: GroupNode }> {
  return api(`/api/groups/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function deleteGroup(id: string): Promise<{ ok: boolean }> {
  return api(`/api/groups/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function fetchLibrary(params: {
  groupId?: string;
  kind?: string;
  q?: string;
  sort?: string;
  sortDir?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  total: number;
  page: number;
  pageSize: number;
  assets: LibraryAsset[];
}> {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") search.set(k, String(v));
  }
  return api(`/api/library?${search.toString()}`);
}

/** Rescan the asset pool in the background — for files copied into it
 *  by hand. Content admins and up. */
export function rescanLibrary(): Promise<{ ok: true }> {
  return api("/api/library/rescan", { method: "POST" });
}

export function moveAsset(
  id: string,
  dir: string | null,
): Promise<{ ok: boolean }> {
  return api(`/api/assets/:id/group`.replace(":id", id), {
    method: "PATCH",
    body: JSON.stringify({ groupId: dir }),
  });
}

export function deleteAsset(id: string): Promise<{ ok: boolean }> {
  return api(`/api/assets/${id}`, { method: "DELETE" });
}

export interface UploadResult {
  uploaded: Array<{
    name: string;
    storedPath: string;
    unpackedFiles: number;
    unpackedBytes: number;
    unpackError?: string;
  }>;
  /** Present on 409 when a same-name file exists in the target group. */
  duplicate?: { fileName: string; existingId: string };
}

/** Upload preflight: name+md5 per file against a target dir. */
export async function checkUpload(
  files: File[],
  dir: string,
  md5s: string[],
): Promise<
  Array<{
    status: "ok" | "same-name" | "same-hash" | "error";
    existingPath?: string;
  }>
> {
  const items = files.map((f, i) => ({ name: f.name, md5: md5s[i] ?? "" }));
  const res = await api<{
    results: Array<never> | Array<{ status: string; existingPath?: string }>;
  }>("/api/upload/check", {
    method: "POST",
    body: JSON.stringify({ dir, items }),
  });
  return (
    (res.results as Array<{
      status: "ok" | "same-name" | "same-hash";
      existingPath?: string;
    }>) ?? []
  );
}

export async function uploadToGroup(
  files: File[],
  dir: string,
  overwrite = false,
): Promise<UploadResult> {
  const form = new FormData();
  // Pair by append order; the server restores each file's own
  // modification time from this metadata (browsers do not expose
  // creation time over multipart).
  const meta = files.map((f) => ({
    name: f.name,
    lastModified: f.lastModified,
  }));
  // Fields FIRST: multipart only exposes fields received before a part
  // on that part (attachFieldsToBody is off server-side).
  form.append("dir", dir ?? "");
  if (overwrite) form.append("overwrite", "true");
  form.append("meta", JSON.stringify(meta));
  for (const f of files) form.append("files", f, f.name);
  const res = await authedFetch("/api/upload", { method: "POST", body: form });
  const body = await res.json();
  if (!res.ok) {
    if (res.status === 409 && body?.error === "duplicate") {
      return { uploaded: [], duplicate: body };
    }
    throw new ApiError(res.status, body?.error ?? `HTTP ${res.status}`);
  }
  return body as UploadResult;
}
