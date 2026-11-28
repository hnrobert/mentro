import { describe, expect, it } from "vitest";
import { dirChainOf, groupOfAsset } from "./pool-paths";

describe("groupOfAsset", () => {
  it("is the directory the file sits in", () => {
    expect(groupOfAsset("实验室ppt/2605实验室介绍.pptx")).toBe("实验室ppt");
  });

  it("keeps the whole path of a nested group", () => {
    expect(
      groupOfAsset("本子/Overleaf Projects (2 items)/中远联合基金/x.pdf"),
    ).toBe("本子/Overleaf Projects (2 items)/中远联合基金");
  });

  it("is null for a file at the root of the pool", () => {
    expect(groupOfAsset("宁波市A类重点实验室报告.pdf")).toBeNull();
  });
});

describe("dirChainOf", () => {
  it("runs from the file's own directory up to the pool root", () => {
    expect(dirChainOf("a/b/c.pdf")).toEqual(["a/b", "a", ""]);
  });

  it("of a file at the root is just the root", () => {
    expect(dirChainOf("c.pdf")).toEqual([""]);
  });
});
