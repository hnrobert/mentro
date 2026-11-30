/** What a mail send needs, read off the settings: which provider
 *  carries the mail and how to reach it. Pure — no I/O — so the rules
 *  of "configured" and the address formats can be tested as they are. */

import type { Settings } from "./settings.service";

/** The field maps a webhook may speak; the names are the library's. */
const PRESET_NAMES = ["smtogo", "generic", "custom_example"] as const;
export type MailPreset = (typeof PRESET_NAMES)[number];

function isPreset(value: string): value is MailPreset {
  return (PRESET_NAMES as readonly string[]).includes(value);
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
 *  Either way a sender address is needed; SMTP then needs a server (and
 *  a password when it logs in), the webhook a URL. */
export function resolveMailRoute(s: Settings): MailRoute | null {
  const fromAddress = s.mailFromAddress.trim();
  if (!fromAddress) return null;
  if (s.mailProvider === "smtp") {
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
      fromDisplay: s.mailFromDisplay.trim(),
      senderDomain: s.mailSenderDomain.trim(),
    };
  }
  const url = s.mailWebhookUrl.trim();
  if (!url) return null;
  return {
    provider: "post",
    url,
    preset: isPreset(s.mailPreset) ? s.mailPreset : "generic",
    token: s.mailPostToken,
    fromAddress,
    fromDisplay: s.mailFromDisplay.trim(),
  };
}
