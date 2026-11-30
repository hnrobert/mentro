import { describe, expect, it } from "vitest";
import en from "../i18n/locales/en";
import {
  SETTINGS_SECTIONS,
  sectionKey,
  sectionMatches,
  sectionsForRole,
  type SettingsSectionId,
} from "./settingsSections";

/** Resolve a dotted key against the English catalog, like `t()` does. */
const text = (key: string): string =>
  key.split(".").reduce<object | string>((node, part) => {
    if (typeof node === "string" || node === null || typeof node !== "object")
      throw new Error(`no such message: ${key}`);
    return (node as Record<string, unknown>)[part] as object | string;
  }, en) as string;

const ids = (role: string | undefined) =>
  sectionsForRole(role).map((s) => s.id);
const byId = (id: SettingsSectionId) =>
  SETTINGS_SECTIONS.find((s) => s.id === id)!;

describe("sectionsForRole", () => {
  it("gives a regular user the account sections only", () => {
    expect(ids("user")).toEqual(["preferences", "account-security"]);
  });

  it("adds content administration for an admin", () => {
    expect(ids("admin")).toEqual([
      "preferences",
      "account-security",
      "user-groups",
    ]);
  });

  it("gives a super admin everything, in display order", () => {
    expect(ids("super_admin")).toEqual(SETTINGS_SECTIONS.map((s) => s.id));
    expect(ids("super_admin")).toHaveLength(8);
  });

  it("keeps the mail configuration to super admins, next to registration", () => {
    expect(ids("admin")).not.toContain("email");
    expect(ids("super_admin").slice(-4)).toEqual([
      "registration",
      "email",
      "translation",
      "models",
    ]);
  });

  it("never shows an administration section to an unknown role", () => {
    expect(ids(undefined)).toEqual(["preferences", "account-security"]);
    expect(ids("bogus")).toEqual(["preferences", "account-security"]);
  });

  it("every section has a title, a description and keywords in the catalog", () => {
    for (const section of SETTINGS_SECTIONS) {
      for (const field of ["title", "description", "keywords"] as const) {
        expect(
          text(sectionKey(section.id, field)).trim().length,
        ).toBeGreaterThan(0);
      }
    }
  });
});

describe("sectionMatches", () => {
  it("an empty query matches everything", () => {
    expect(sectionMatches(byId("translation"), "", text)).toBe(true);
    expect(sectionMatches(byId("translation"), "   ", text)).toBe(true);
  });

  it("matches a title or description, ignoring case", () => {
    expect(sectionMatches(byId("registration"), "approval", text)).toBe(true);
    expect(sectionMatches(byId("registration"), "REGISTRATION", text)).toBe(
      true,
    );
    expect(sectionMatches(byId("user-groups"), "granted", text)).toBe(true);
    expect(sectionMatches(byId("registration"), "glossary", text)).toBe(false);
  });

  it("the mounted-directories section is gone: the pool is the only source", () => {
    expect(SETTINGS_SECTIONS.map((s) => s.id)).not.toContain("sources");
    expect(sectionMatches(byId("models"), "mounted", text)).toBe(false);
  });

  it("matches the keywords, so technical terms find their section", () => {
    expect(sectionMatches(byId("translation"), "deepl", text)).toBe(true);
    expect(sectionMatches(byId("models"), "api key", text)).toBe(true);
    expect(sectionMatches(byId("users"), "approve", text)).toBe(true);
  });

  it("the mail terms find the email section, and only it", () => {
    for (const term of ["smtp", "webhook", "tls", "bearer", "发信"]) {
      const hits = SETTINGS_SECTIONS.filter((s) =>
        sectionMatches(s, term, text),
      );
      expect(
        hits.map((s) => s.id),
        term,
      ).toEqual(["email"]);
    }
  });

  it("a Chinese query finds a section in either interface language", () => {
    expect(sectionMatches(byId("account-security"), "密码", text)).toBe(true);
    expect(sectionMatches(byId("translation"), "翻译", text)).toBe(true);
    expect(sectionMatches(byId("translation"), "密码", text)).toBe(false);
  });

  it("every term has to match", () => {
    expect(sectionMatches(byId("models"), "default model", text)).toBe(true);
    expect(sectionMatches(byId("models"), "model glossary", text)).toBe(false);
  });

  it("the search narrows the page down", () => {
    const all = SETTINGS_SECTIONS.filter((s) =>
      sectionMatches(s, "password", text),
    );
    expect(all.map((s) => s.id)).toEqual(["account-security", "users"]);
  });
});
