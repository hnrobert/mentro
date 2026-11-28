import { afterEach, describe, expect, it, vi } from "vitest";
import type { RouteLocationNormalized } from "vue-router";

// The real message catalog is created by a browser (it reads the stored
// language when it loads); the trail needs two labels from it.
vi.mock("@/i18n", () => ({
  i18n: {
    global: {
      t: (key: string) =>
        new Map([
          ["nav.library", "Library"],
          ["settings.title", "Settings"],
        ]).get(key) ?? key,
    },
  },
}));

import {
  buildTrail,
  clearPageLabel,
  fileNameOf,
  rememberAssetName,
  setPageLabel,
} from "./useBreadcrumbs";

/** The parts of a route the trail reads. */
const route = (name: string, path: string, id?: string) =>
  ({
    name,
    path,
    params: id ? { id } : {},
  }) as unknown as RouteLocationNormalized;

const library = { label: "Library", to: "/library" };
const seen = "01SEEN0000000000000000000A";
const unknown = "01UNKNOWN0000000000000000";

describe("the trail of an asset page", () => {
  afterEach(() => {
    clearPageLabel("asset-detail");
  });

  it("names the file at once when the app has already seen it", () => {
    rememberAssetName(seen, "Report.pdf");

    expect(buildTrail(route("asset-detail", `/library/${seen}`, seen))).toEqual(
      [library, { label: "Report.pdf", pending: false }],
    );
  });

  it("never shows the id from the address while the name is unknown", () => {
    const [first, page] = buildTrail(
      route("asset-detail", `/library/${unknown}`, unknown),
    );

    expect(first).toEqual(library);
    expect(page?.label).toBe("");
    expect(page?.pending).toBe(true);
  });

  it("takes the name the page itself reports over the remembered one", () => {
    rememberAssetName(seen, "Old name.pdf");
    setPageLabel("asset-detail", "Renamed.pdf");

    expect(
      buildTrail(route("asset-detail", `/library/${seen}`, seen))[1],
    ).toEqual({ label: "Renamed.pdf", pending: false });
  });

  it("remembers names per asset", () => {
    rememberAssetName(seen, "Report.pdf");

    expect(
      buildTrail(route("asset-detail", `/library/${unknown}`, unknown))[1]
        ?.pending,
    ).toBe(true);
  });
});

describe("the rest of the trail", () => {
  it("is one crumb on the library page", () => {
    expect(buildTrail(route("library", "/library"))).toEqual([library]);
  });

  it("names a settings section only once the page reported one", () => {
    const settings = { label: "Settings", to: "/settings" };
    expect(buildTrail(route("settings", "/settings"))).toEqual([settings]);

    setPageLabel("settings", "Users");
    expect(buildTrail(route("settings", "/settings"))).toEqual([
      settings,
      { label: "Users" },
    ]);
    clearPageLabel("settings");
  });

  it("is empty on the search home", () => {
    expect(buildTrail(route("search", "/"))).toEqual([]);
  });
});

describe("fileNameOf", () => {
  it("is the last stretch of the path", () => {
    expect(fileNameOf("池/报告/文件 v2.pdf")).toBe("文件 v2.pdf");
  });

  it("is the path itself when no file name can be told from it", () => {
    expect(fileNameOf("notes.md")).toBe("notes.md");
    expect(fileNameOf("池/")).toBe("池/");
  });
});
