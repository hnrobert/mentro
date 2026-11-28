import { describe, expect, it } from "vitest";
import { flattenGroups, GROUP_INDENT, type GroupNode } from "./library";

/** A group with just what the tree holds (the API adds more). */
const group = (id: string, children: GroupNode[] = []): GroupNode =>
  ({
    id,
    name: id.split("/").pop() ?? id,
    parentId: null,
    sortOrder: 0,
    fileCount: 0,
    visibility: "internal",
    children,
  }) as GroupNode;

// 实验室ppt
// ├── from brb
// │   └── 旧稿
// └── 汇报
// 本子
describe("flattenGroups", () => {
  const tree = [
    group("实验室ppt", [
      group("实验室ppt/from brb", [group("实验室ppt/from brb/旧稿")]),
      group("实验室ppt/汇报"),
    ]),
    group("本子"),
  ];

  it("lists every group, children right after their parent", () => {
    expect(flattenGroups(tree).map((r) => r.group.id)).toEqual([
      "实验室ppt",
      "实验室ppt/from brb",
      "实验室ppt/from brb/旧稿",
      "实验室ppt/汇报",
      "本子",
    ]);
  });

  it("says how deep each one sits", () => {
    expect(flattenGroups(tree).map((r) => r.depth)).toEqual([0, 1, 2, 1, 0]);
  });

  it("is the same group objects, not copies", () => {
    const rows = flattenGroups(tree);
    expect(rows[1]?.group).toBe(tree[0]?.children[0]);
  });

  it("of an empty tree is empty", () => {
    expect(flattenGroups([])).toEqual([]);
  });
});

describe("GROUP_INDENT", () => {
  it("is made of no-break spaces only: ordinary ones collapse in an option", () => {
    expect(GROUP_INDENT.length).toBeGreaterThan(0);
    expect([...GROUP_INDENT].every((c) => c === "\u00A0")).toBe(true);
  });
});
