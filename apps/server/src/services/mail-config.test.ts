import { describe, expect, it } from "vitest";
import { fromHeader, resolveMailRoute } from "./mail-config";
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
  mailPreset: "generic",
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

  it("needs a sender address either way", () => {
    expect(resolveMailRoute({ ...SMTP, mailFromAddress: "  " })).toBeNull();
    expect(
      resolveMailRoute(withMail({ mailWebhookUrl: "https://relay.test/mail" })),
    ).toBeNull();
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
      preset: "generic",
      token: "tok",
      fromAddress: "noreply@example.edu",
      fromDisplay: "",
    });
  });

  it("falls back to the generic webhook format for a name it does not know", () => {
    const route = resolveMailRoute(
      withMail({
        mailWebhookUrl: "https://relay.test",
        mailFromAddress: "a@b.co",
        mailPreset: "fax",
      }),
    );
    expect(route).toMatchObject({ preset: "generic" });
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
