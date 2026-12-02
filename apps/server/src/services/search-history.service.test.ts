import { describe, expect, it } from "vitest";
import {
  KEEP_SEARCHES,
  MAX_QUERY_LENGTH,
  normalizeSearchQuery,
} from "./search-history.service";

describe("normalizeSearchQuery", () => {
  it("keeps a query as typed, without the space around it", () => {
    expect(normalizeSearchQuery("  实验室 安全  ")).toBe("实验室 安全");
    expect(normalizeSearchQuery("a  b")).toBe("a  b");
  });

  it("has nothing to keep for blank text, or anything but text", () => {
    expect(normalizeSearchQuery("")).toBeNull();
    expect(normalizeSearchQuery("   \n\t ")).toBeNull();
    expect(normalizeSearchQuery(undefined)).toBeNull();
    expect(normalizeSearchQuery(null)).toBeNull();
    expect(normalizeSearchQuery(42)).toBeNull();
    expect(normalizeSearchQuery(["a"])).toBeNull();
  });

  it("keeps a search as long as the limit and refuses what is past it", () => {
    expect(MAX_QUERY_LENGTH).toBe(200);
    expect(normalizeSearchQuery("x".repeat(200))).toBe("x".repeat(200));
    expect(normalizeSearchQuery("x".repeat(201))).toBeNull();
    // …counted as typed, not in bytes
    expect(normalizeSearchQuery("实".repeat(200))).toBe("实".repeat(200));
    expect(normalizeSearchQuery("实".repeat(201))).toBeNull();
  });

  it("the limit is a round number of recent searches", () => {
    expect(KEEP_SEARCHES).toBe(20);
  });
});
