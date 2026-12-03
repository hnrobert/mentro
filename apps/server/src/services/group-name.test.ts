import { describe, expect, it } from "vitest";
import { dirName } from "./group-name";

/** The message of the error thrown — or a marker, when none is. */
function outcome(raw: unknown): string {
  try {
    return `ok:${dirName(raw)}`;
  } catch (err) {
    return `error:${(err as { code?: number; message?: string }).code}:${
      (err as { message?: string }).message
    }`;
  }
}

describe("dirName", () => {
  it("is the name as typed, without the space around it", () => {
    expect(dirName("  实验室 ppt  ")).toBe("实验室 ppt");
    expect(dirName("Overleaf Projects (2 items)")).toBe(
      "Overleaf Projects (2 items)",
    );
  });

  it("keeps dots that are part of a name", () => {
    expect(dirName("v1.2")).toBe("v1.2");
    expect(dirName(".hidden-ish")).toBe(".hidden-ish");
    expect(dirName("a..b")).toBe("a..b");
  });

  it("refuses what is not a folder name", () => {
    for (const raw of ["", "   ", ".", "..", " .. ", "a/b", "a/ /b", "a\0b"]) {
      expect(outcome(raw)).toMatch(/^error:400:/);
    }
  });

  it("…saying which of the two rules was broken", () => {
    expect(outcome("")).toBe("error:400:name required");
    expect(outcome("   ")).toBe("error:400:name required");
    expect(outcome("a/b")).toBe(
      "error:400:invalid name: a group name is one folder name, without slashes",
    );
    expect(outcome("..")).toBe(
      "error:400:invalid name: a group name is one folder name, without slashes",
    );
  });

  it("refuses anything that is not text", () => {
    for (const raw of [undefined, null, 42, {}, ["a"]]) {
      expect(outcome(raw)).toBe("error:400:name required");
    }
  });
});
