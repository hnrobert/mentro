/** An account's recent searches: what the search box offers before
 *  anything is typed. One row per distinct query, the newest first, and
 *  only the latest few kept. Each account sees its own — nothing here
 *  reads or writes another user's rows. */

import { ulid } from "ulid";
import { AppDataSource } from "../db/data-source";
import { SearchHistory } from "../db/entities";
import { serializedTx } from "../db/tx";
import { ServiceError } from "../lib/errors";

/** How many recent searches an account keeps. */
export const KEEP_SEARCHES = 20;
/** Longer text is a passage pasted into the box, not a search. */
export const MAX_QUERY_LENGTH = 200;

export interface SearchHistoryEntry {
  id: string;
  query: string;
  /** Ms since the epoch. */
  searchedAt: number;
}

/** The query as it is kept — or null when there is nothing worth
 *  keeping (blank, or longer than a search is). */
export function normalizeSearchQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const query = raw.trim();
  if (!query || query.length > MAX_QUERY_LENGTH) return null;
  return query;
}

function repo() {
  return AppDataSource.getRepository(SearchHistory);
}

/** Newest first. Ids are ULIDs, so on the same millisecond the later one
 *  still comes first. */
const newestFirst = { searchedAt: "DESC", id: "DESC" } as const;

function toEntry(row: SearchHistory): SearchHistoryEntry {
  return { id: row.id, query: row.query, searchedAt: Number(row.searchedAt) };
}

export async function listSearchHistory(
  userId: string,
): Promise<SearchHistoryEntry[]> {
  const rows = await repo().find({
    where: { userId },
    order: newestFirst,
  });
  return rows.map(toEntry);
}

/** Keep a search: back to the top if it was there already, and the
 *  oldest beyond KEEP_SEARCHES forgotten. Answers with the list as it
 *  stands now. */
export async function recordSearch(
  userId: string,
  raw: unknown,
): Promise<SearchHistoryEntry[]> {
  const query = normalizeSearchQuery(raw);
  if (!query) throw new ServiceError(400, "query required");
  await serializedTx(async (m) => {
    const history = m.getRepository(SearchHistory);
    await history.delete({ userId, query });
    await history.insert({
      id: ulid(),
      userId,
      query,
      searchedAt: Date.now(),
    });
    const kept = await history.find({
      where: { userId },
      order: newestFirst,
      select: { id: true },
    });
    const stale = kept.slice(KEEP_SEARCHES);
    if (stale.length > 0) await history.delete(stale.map((row) => row.id));
  });
  return listSearchHistory(userId);
}

/** Forget one search; false when the account had no such entry. */
export async function removeSearch(
  userId: string,
  id: string,
): Promise<boolean> {
  const result = await repo().delete({ userId, id });
  return (result.affected ?? 0) > 0;
}

/** Forget them all — Settings' "Clear search history". */
export async function clearSearchHistory(userId: string): Promise<number> {
  const result = await repo().delete({ userId });
  return result.affected ?? 0;
}
