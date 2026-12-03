/** A group is a directory, and its name is one path segment. Pure — no
 *  I/O — so the rule of what may be a name is tested as it is. */

import { ServiceError } from "../lib/errors";

/** The name as it may be used, or a 400 saying why it may not. */
export function dirName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) throw new ServiceError(400, "name required");
  if (
    name === "." ||
    name === ".." ||
    name.includes("/") ||
    name.includes("\0")
  ) {
    throw new ServiceError(
      400,
      "invalid name: a group name is one folder name, without slashes",
    );
  }
  return name;
}
