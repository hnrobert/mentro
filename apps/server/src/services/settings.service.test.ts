import { describe, expect, it } from "vitest";
import { mailProviderOf, normalizeMailPatch } from "./settings.service";

describe("mailProviderOf", () => {
  it("is what was stored, when it is one of the two", () => {
    expect(mailProviderOf("smtp", "https://relay.test")).toBe("smtp");
    expect(mailProviderOf("post", "")).toBe("post");
  });

  it("of an instance that only ever had a webhook is that webhook", () => {
    expect(mailProviderOf(undefined, "https://relay.test")).toBe("post");
  });

  it("of a fresh instance is SMTP", () => {
    expect(mailProviderOf(undefined, "  ")).toBe("smtp");
  });

  it("ignores a stored name that is not one of the two", () => {
    expect(mailProviderOf("carrier-pigeon", "")).toBe("smtp");
  });
});

describe("normalizeMailPatch", () => {
  it("leaves a patch without mail fields as it is", () => {
    expect(normalizeMailPatch({ allowRegistration: false })).toEqual({
      allowRegistration: false,
    });
  });

  it("takes either provider name", () => {
    expect(normalizeMailPatch({ mailProvider: "post" })).toMatchObject({
      mailProvider: "post",
    });
    expect(normalizeMailPatch({ mailProvider: "smtp" })).toMatchObject({
      mailProvider: "smtp",
    });
  });

  it("refuses any other provider", () => {
    expect(() => normalizeMailPatch({ mailProvider: "fax" })).toThrow(
      expect.objectContaining({ code: 400 }),
    );
  });

  it("keeps a port in range, as a whole number", () => {
    expect(normalizeMailPatch({ mailSmtpPort: 465 })).toMatchObject({
      mailSmtpPort: 465,
    });
    expect(normalizeMailPatch({ mailSmtpPort: "2525" })).toMatchObject({
      mailSmtpPort: 2525,
    });
    expect(normalizeMailPatch({ mailSmtpPort: 587.9 })).toMatchObject({
      mailSmtpPort: 587,
    });
  });

  it("pulls an out-of-range port back into range", () => {
    expect(normalizeMailPatch({ mailSmtpPort: 0 })).toMatchObject({
      mailSmtpPort: 1,
    });
    expect(normalizeMailPatch({ mailSmtpPort: 70000 })).toMatchObject({
      mailSmtpPort: 65535,
    });
  });

  it("falls back to the default port for anything that is not a number", () => {
    for (const mailSmtpPort of ["", "  ", "soon", null, {}, NaN]) {
      expect(normalizeMailPatch({ mailSmtpPort })).toMatchObject({
        mailSmtpPort: 587,
      });
    }
  });
});
