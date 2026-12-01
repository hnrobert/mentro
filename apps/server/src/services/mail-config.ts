/** What a mail send needs, read off the settings: which provider
 *  carries the mail and how to reach it. Pure — no I/O — so the rules
 *  of "configured" and the address formats can be tested as they are. */

import type { Settings } from "./settings.service";

/** The field maps a webhook may speak; the names are the library's. */
const PRESET_NAMES = ["smtogo", "generic", "custom_example"] as const;
export type MailPreset = (typeof PRESET_NAMES)[number];

/** The format a webhook uses when none was chosen — or one that is not
 *  known: Custom Example, `{ email, subject, content }`. */
export const DEFAULT_MAIL_PRESET: MailPreset = "custom_example";

function isPreset(value: string): value is MailPreset {
  return (PRESET_NAMES as readonly string[]).includes(value);
}

/** Whether a format's JSON carries the sender. Custom Example does not:
 *  the relay picks its own, so there is no sender to configure for it. */
export function carriesSender(preset: MailPreset): boolean {
  return preset !== "custom_example";
}

export interface SmtpRoute {
  provider: "smtp";
  host: string;
  port: number;
  /** TLS from the first byte of the connection (usually port 465). */
  secure: boolean;
  /** Require the STARTTLS upgrade (usually port 587 or 25). */
  requireTLS: boolean;
  /** Log in as the from-address; null when the server takes anyone. */
  auth: { user: string; pass: string } | null;
  fromAddress: string;
  fromDisplay: string;
  /** Domain of the Message-ID; empty lets the server pick one. */
  senderDomain: string;
}

export interface PostRoute {
  provider: "post";
  url: string;
  /** Preset of the webhook's JSON: which key carries which field. */
  preset: MailPreset;
  /** Bearer token for the webhook; empty sends no Authorization header. */
  token: string;
  fromAddress: string;
  fromDisplay: string;
}

export type MailRoute = SmtpRoute | PostRoute;

/** The From header — and what a webhook receives as `from`: the display
 *  name in front of the address when there is one. */
export function fromHeader(route: MailRoute): string {
  const name = route.fromDisplay.trim();
  return name ? `${name} <${route.fromAddress}>` : route.fromAddress;
}

/** The route outgoing mail takes, or null while mail is not configured.
 *  SMTP needs a server and the sender's address (it is the login too),
 *  and a password when it logs in. The webhook needs a URL, and the
 *  sender's address only when its format carries it. */
export function resolveMailRoute(s: Settings): MailRoute | null {
  const preset = isPreset(s.mailPreset) ? s.mailPreset : DEFAULT_MAIL_PRESET;
  const smtp = s.mailProvider === "smtp";
  const fromAddress = s.mailFromAddress.trim();
  if (!fromAddress && (smtp || carriesSender(preset))) return null;
  const fromDisplay = s.mailFromDisplay.trim();
  if (smtp) {
    const host = s.mailSmtpServer.trim();
    if (!host) return null;
    const pass = s.mailSmtpPassword;
    if (s.mailSmtpAuth && !pass) return null;
    return {
      provider: "smtp",
      host,
      port: s.mailSmtpPort,
      secure: s.mailSmtpSsl,
      requireTLS: s.mailSmtpTls,
      auth: s.mailSmtpAuth ? { user: fromAddress, pass } : null,
      fromAddress,
      fromDisplay,
      senderDomain: s.mailSenderDomain.trim(),
    };
  }
  const url = s.mailWebhookUrl.trim();
  if (!url) return null;
  return {
    provider: "post",
    url,
    preset,
    token: s.mailPostToken,
    fromAddress,
    fromDisplay,
  };
}
