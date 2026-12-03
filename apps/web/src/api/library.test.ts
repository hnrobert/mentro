import { describe, expect, it } from "vitest";
import {
  flattenGroups,
  GROUP_INDENT,
  partlyPickedDirectories,
  pickedDirectories,
  toggleGroupSelection,
  type GroupNode,
} from "./library";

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

// 实验室ppt
// ├── from brb
// │   └── 旧稿
// └── 汇报
// 本子
// └── 海报
describe("toggleGroupSelection", () => {
  const tree = [
    group("实验室ppt", [
      group("实验室ppt/from brb", [group("实验室ppt/from brb/旧稿")]),
      group("实验室ppt/汇报"),
    ]),
    group("本子", [group("本子/海报")]),
  ];
  const LAB = "实验室ppt";
  const BRB = "实验室ppt/from brb";
  const OLD = "实验室ppt/from brb/旧稿";
  const TALK = "实验室ppt/汇报";
  const NOTES = "本子";
  const POSTER = "本子/海报";
  const toggle = (on: string[], id: string) =>
    [...toggleGroupSelection(new Set(on), id, tree)].sort();
  const ALL_LAB = [LAB, BRB, OLD, TALK].sort();

  it("picking a directory picks everything inside it", () => {
    expect(toggle([], LAB)).toEqual(ALL_LAB);
    expect(toggle([], BRB)).toEqual([BRB, OLD].sort());
  });

  it("unpicking it empties its subtree, whatever was picked below", () => {
    expect(toggle(ALL_LAB, LAB)).toEqual([]);
    expect(toggle([OLD, BRB, TALK, "x"], BRB)).toEqual([TALK, "x"].sort());
  });

  it("unpicking one part takes the parent off the tick: the rest stays", () => {
    expect(toggle(ALL_LAB, BRB)).toEqual([TALK]);
    // …a level deeper: with nothing picked below "from brb" any more,
    // that directory is simply off, like its parent
    expect(toggle(ALL_LAB, OLD)).toEqual([TALK]);
  });

  it("unpicking a parent leaves what is above it as it was", () => {
    expect(toggle([NOTES, POSTER, LAB, BRB, OLD, TALK], LAB)).toEqual([
      NOTES,
      POSTER,
    ]);
  });

  it("picking the last missing part does not pick the directory: its own files are not", () => {
    // Every part of 实验室ppt is picked here; the directory itself is not.
    expect(toggle([TALK], BRB)).toEqual([BRB, OLD, TALK].sort());
    expect(toggle([TALK, OLD], BRB)).toEqual([BRB, OLD, TALK].sort());
  });

  it("picking a part leaves the directory above it alone, whatever it held", () => {
    expect(toggle([], TALK)).toEqual([TALK]);
    // …even when that was the directory's only part
    expect(toggle([], OLD)).toEqual([OLD]);
  });

  it("a dashed directory is picked whole by clicking it — its own files with the rest", () => {
    expect(toggle([BRB, OLD, TALK], LAB)).toEqual(ALL_LAB);
    expect(toggle([POSTER], NOTES)).toEqual([NOTES, POSTER].sort());
  });

  it("an id the tree does not hold is a plain checkbox", () => {
    expect(toggle([TALK], "__ungrouped__")).toEqual(
      [TALK, "__ungrouped__"].sort(),
    );
    expect(toggle([TALK, "__ungrouped__"], "__ungrouped__")).toEqual([TALK]);
  });

  it("answers a new set and leaves the one it was given alone", () => {
    const given = new Set([TALK]);
    const next = toggleGroupSelection(given, BRB, tree);
    expect(given).toEqual(new Set([TALK]));
    expect(next).not.toBe(given);
  });
});

describe("partlyPickedDirectories", () => {
  const tree = [
    group("实验室ppt", [
      group("实验室ppt/from brb", [group("实验室ppt/from brb/旧稿")]),
      group("实验室ppt/汇报"),
    ]),
    group("本子"),
  ];
  const dashed = (on: string[]) =>
    [...partlyPickedDirectories(new Set(on), tree)].sort();

  it("is empty when nothing is picked, or only whole directories are", () => {
    expect(dashed([])).toEqual([]);
    expect(dashed(["本子"])).toEqual([]);
  });

  it("is a directory with every part picked: its own files are not picked", () => {
    expect(
      dashed([
        "实验室ppt/from brb",
        "实验室ppt/from brb/旧稿",
        "实验室ppt/汇报",
      ]),
    ).toEqual(["实验室ppt"]);
  });

  it("is not a directory with nothing picked below it, even after some was", () => {
    expect(
      dashed([
        "实验室ppt",
        "实验室ppt/from brb",
        "实验室ppt/from brb/旧稿",
        "实验室ppt/汇报",
      ]),
    ).toEqual([]);
    expect(dashed(["实验室ppt/汇报"])).toEqual(["实验室ppt"]);
    // "from brb" lost its only part: it is off, not dashed
    expect(dashed(["实验室ppt/汇报"])).not.toContain("实验室ppt/from brb");
  });

  it("is the directory with some, not all, of its parts picked", () => {
    expect(dashed(["实验室ppt/汇报"])).toEqual(["实验室ppt"]);
  });

  it("is every directory on the way down to one picked part", () => {
    expect(dashed(["实验室ppt/from brb/旧稿"])).toEqual([
      "实验室ppt",
      "实验室ppt/from brb",
    ]);
  });

  it("leaves out a directory that is picked whole", () => {
    expect(
      dashed([
        "实验室ppt",
        "实验室ppt/from brb",
        "实验室ppt/from brb/旧稿",
        "实验室ppt/汇报",
      ]),
    ).toEqual([]);
  });
});

describe("pickedDirectories", () => {
  const tree = [
    group("实验室ppt", [
      group("实验室ppt/from brb", [group("实验室ppt/from brb/旧稿")]),
      group("实验室ppt/汇报"),
    ]),
    group("本子"),
  ];
  const picked = (on: string[]) => pickedDirectories(new Set(on), tree);

  it("is empty for nothing picked", () => {
    expect(picked([])).toEqual([]);
  });

  it("keeps a picked directory and drops what is picked inside it", () => {
    expect(
      picked(["实验室ppt", "实验室ppt/from brb", "实验室ppt/from brb/旧稿"]),
    ).toEqual(["实验室ppt"]);
  });

  it("keeps each picked part when the directory above is only dashed", () => {
    expect(picked(["实验室ppt/from brb/旧稿", "实验室ppt/汇报"])).toEqual([
      "实验室ppt/from brb/旧稿",
      "实验室ppt/汇报",
    ]);
    // …all of them, when every part is picked and the directory is not
    expect(
      picked([
        "实验室ppt/from brb",
        "实验室ppt/from brb/旧稿",
        "实验室ppt/汇报",
      ]),
    ).toEqual(["实验室ppt/from brb", "实验室ppt/汇报"]);
  });

  it("lists them in the tree's order, and keeps what is outside the tree", () => {
    expect(picked(["本子", "实验室ppt/汇报", "__ungrouped__"])).toEqual([
      "实验室ppt/汇报",
      "本子",
      "__ungrouped__",
    ]);
  });
});
