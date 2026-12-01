import { describe, expect, it } from "vitest";
import { carriesSender, fromHeader, resolveMailRoute } from "./mail-config";
import type { Settings } from "./settings.service";

/** Every field the route is read from, at "nothing configured". */
const off: Pick<
  Settings,
  | "mailProvider"
  | "mailFromAddress"
  | "mailFromDisplay"
  | "mailSenderDomain"
  | "mailSmtpServer"
  | "mailSmtpPort"
  | "mailSmtpSsl"
  | "mailSmtpTls"
  | "mailSmtpAuth"
  | "mailSmtpPassword"
  | "mailWebhookUrl"
  | "mailPreset"
  | "mailPostToken"
> = {
  mailProvider: "post",
  mailFromAddress: "",
  mailFromDisplay: "",
  mailSenderDomain: "",
  mailSmtpServer: "",
  mailSmtpPort: 587,
  mailSmtpSsl: false,
  mailSmtpTls: true,
  mailSmtpAuth: true,
  mailSmtpPassword: "",
  mailWebhookUrl: "",
  mailPreset: "custom_example",
  mailPostToken: "",
};
const withMail = (mail: Partial<typeof off>): Settings =>
  ({ ...off, ...mail }) as Settings;

const SMTP = withMail({
  mailProvider: "smtp",
  mailSmtpServer: "smtp.example.edu",
  mailFromAddress: "noreply@example.edu",
  mailSmtpPassword: "secret",
});

describe("resolveMailRoute", () => {
  it("is null while nothing usable is configured", () => {
    expect(resolveMailRoute(withMail({}))).toBeNull();
  });

  it("needs a sender address for SMTP, and for a webhook format that carries it", () => {
    expect(resolveMailRoute({ ...SMTP, mailFromAddress: "  " })).toBeNull();
    expect(
      resolveMailRoute(
        withMail({
          mailWebhookUrl: "https://relay.test/mail",
          mailPreset: "smtogo",
        }),
      ),
    ).toBeNull();
    expect(
      resolveMailRoute(
        withMail({
          mailWebhookUrl: "https://relay.test/mail",
          mailPreset: "generic",
        }),
      ),
    ).toBeNull();
  });

  it("needs no sender address for a webhook format that leaves it to the relay", () => {
    expect(
      resolveMailRoute(withMail({ mailWebhookUrl: "https://relay.test/mail" })),
    ).toEqual({
      provider: "post",
      url: "https://relay.test/mail",
      preset: "custom_example",
      token: "",
      fromAddress: "",
      fromDisplay: "",
    });
  });

  it("reads an SMTP server off the settings, logging in as the sender", () => {
    expect(resolveMailRoute(SMTP)).toEqual({
      provider: "smtp",
      host: "smtp.example.edu",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: "noreply@example.edu", pass: "secret" },
      fromAddress: "noreply@example.edu",
      fromDisplay: "",
      senderDomain: "",
    });
  });

  it("needs no password for a server that takes anyone", () => {
    const route = resolveMailRoute({
      ...SMTP,
      mailSmtpAuth: false,
      mailSmtpPassword: "",
    });
    expect(route).toMatchObject({ provider: "smtp", auth: null });
  });

  it("is null for an SMTP server it should log in to but has no password for", () => {
    expect(resolveMailRoute({ ...SMTP, mailSmtpPassword: "" })).toBeNull();
    expect(resolveMailRoute({ ...SMTP, mailSmtpServer: "" })).toBeNull();
  });

  it("reads a webhook off the settings, with its token", () => {
    expect(
      resolveMailRoute(
        withMail({
          mailWebhookUrl: " https://relay.test/mail ",
          mailFromAddress: "noreply@example.edu",
          mailPostToken: "tok",
        }),
      ),
    ).toEqual({
      provider: "post",
      url: "https://relay.test/mail",
      preset: "custom_example",
      token: "tok",
      fromAddress: "noreply@example.edu",
      fromDisplay: "",
    });
  });

  it("reads a webhook's format off the settings", () => {
    const route = resolveMailRoute(
      withMail({
        mailWebhookUrl: "https://relay.test",
        mailFromAddress: "a@b.co",
        mailPreset: "smtogo",
      }),
    );
    expect(route).toMatchObject({ provider: "post", preset: "smtogo" });
  });

  it("falls back to Custom Example for a format it does not know", () => {
    const route = resolveMailRoute(
      withMail({
        mailWebhookUrl: "https://relay.test",
        mailFromAddress: "a@b.co",
        mailPreset: "fax",
      }),
    );
    expect(route).toMatchObject({ preset: "custom_example" });
  });
});

describe("carriesSender", () => {
  it("is true of the formats with a from key, and not of Custom Example", () => {
    expect(carriesSender("smtogo")).toBe(true);
    expect(carriesSender("generic")).toBe(true);
    expect(carriesSender("custom_example")).toBe(false);
  });
});

describe("fromHeader", () => {
  const route = resolveMailRoute(SMTP)!;

  it("is the bare address without a display name", () => {
    expect(fromHeader(route)).toBe("noreply@example.edu");
  });

  it("puts the display name in front of the address", () => {
    expect(fromHeader({ ...route, fromDisplay: " Mentro " })).toBe(
      "Mentro <noreply@example.edu>",
    );
  });
});
