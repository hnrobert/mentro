import { findSettings, upsertSetting } from "../repositories/misc.repository";
import { ServiceError } from "../lib/errors";
import { DEFAULT_MAIL_PRESET } from "./mail-config";

/** App-wide settings persisted in the settings table. Complex values
 *  are JSON-encoded; credential values are masked on read (see
 *  MASKED_KEYS) and a masked value on update means "unchanged". */

export interface GlossaryEntry {
  src: string;
  dst: string;
}

/** How outgoing mail leaves the server: straight to an SMTP server, or
 *  as a POST to a webhook relay. */
export type MailProvider = "smtp" | "post";

export interface Settings {
  allowRegistration: boolean;
  /** When true, new registrations require admin approval after email verification. */
  requireApproval: boolean;
  mailProvider: MailProvider;
  /** Webhook relay: the URL, the preset that maps fields onto its JSON,
   *  and an optional bearer token. */
  mailWebhookUrl: string;
  mailPreset: string;
  mailPostToken: string;
  /** SMTP server: host, port, TLS from the first byte (usually 465), the
   *  STARTTLS upgrade (usually 587/25), and whether to log in with the
   *  from-address and mailSmtpPassword. */
  mailSmtpServer: string;
  mailSmtpPort: number;
  mailSmtpSsl: boolean;
  mailSmtpTls: boolean;
  mailSmtpAuth: boolean;
  mailSmtpPassword: string;
  /** Sender: the address (and the SMTP login), a display name for the
   *  From header, and the domain of the Message-ID. */
  mailFromAddress: string;
  mailFromDisplay: string;
  mailSenderDomain: string;
  /** Extra translation targets beyond the always-on zh<->en pair
   *  (subset of EXTRA_LANGS). */
  translateEnabledLangs: string[];
  /** Fallback chain order; unconfigured members are skipped. */
  translateBackendOrder: string[];
  /** Translation pacing (units/min). */
  translateRatePerMin: number;
  /** Domain glossary injected into LLM translation prompts. */
  translateGlossary: GlossaryEntry[];
  translateDeeplKey: string;
  translateDeeplPro: boolean;
  translateBaiduAppid: string;
  translateBaiduKey: string;
  translateGoogleKey: string;
  translateLibreUrl: string;
  translateLibreKey: string;
}

/** Languages admin can enable beyond zh/en. */
export const EXTRA_LANGS = ["ja", "ko", "de", "fr", "ru", "es"] as const;
export const BASE_LANGS = ["zh", "en"] as const;

const SECRET = "__set__";
const MASKED_KEYS = [
  "translateDeeplKey",
  "translateBaiduAppid",
  "translateBaiduKey",
  "translateGoogleKey",
  "translateLibreKey",
  "mailSmtpPassword",
  "mailPostToken",
] as const;

const DEFAULTS: Settings = {
  allowRegistration: true,
  requireApproval: false,
  mailProvider: "smtp",
  mailWebhookUrl: "",
  mailPreset: DEFAULT_MAIL_PRESET,
  mailPostToken: "",
  mailSmtpServer: "",
  mailSmtpPort: 587,
  mailSmtpSsl: false,
  mailSmtpTls: true,
  mailSmtpAuth: true,
  mailSmtpPassword: "",
  mailFromAddress: "",
  mailFromDisplay: "",
  mailSenderDomain: "",
  translateEnabledLangs: [],
  translateBackendOrder: ["llm", "deepl", "baidu", "google", "libre"],
  translateRatePerMin: 30,
  translateGlossary: [],
  translateDeeplKey: "",
  translateDeeplPro: false,
  translateBaiduAppid: "",
  translateBaiduKey: "",
  translateGoogleKey: "",
  translateLibreUrl: "",
  translateLibreKey: "",
};

function decodeValue<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** All translation target languages for a settings snapshot: zh/en are
 *  always on (bidirectional), extras come from the checkbox list. */
export function targetLangsOf(settings: Settings): string[] {
  const extras = settings.translateEnabledLangs.filter((l) =>
    (EXTRA_LANGS as readonly string[]).includes(l),
  );
  return [...BASE_LANGS, ...extras];
}

export async function getSettings(): Promise<Settings> {
  const rows = await findSettings();
  const out: Settings = { ...DEFAULTS };
  for (const row of rows) {
    switch (row.key) {
      case "allowRegistration":
        out.allowRegistration = row.value === "true";
        break;
      case "requireApproval":
        out.requireApproval = row.value === "true";
        break;
      case "mailWebhookUrl":
        out.mailWebhookUrl = row.value;
        break;
      case "mailPreset":
        out.mailPreset = row.value;
        break;
      case "mailPostToken":
        out.mailPostToken = row.value;
        break;
      case "mailSmtpServer":
        out.mailSmtpServer = row.value;
        break;
      case "mailSmtpPort": {
        const port = Number(row.value);
        out.mailSmtpPort =
          Number.isInteger(port) && port >= 1 && port <= 65535
            ? port
            : DEFAULTS.mailSmtpPort;
        break;
      }
      case "mailSmtpSsl":
        out.mailSmtpSsl = row.value === "true";
        break;
      case "mailSmtpTls":
        out.mailSmtpTls = row.value === "true";
        break;
      case "mailSmtpAuth":
        out.mailSmtpAuth = row.value === "true";
        break;
      case "mailSmtpPassword":
        out.mailSmtpPassword = row.value;
        break;
      case "mailFromAddress":
        out.mailFromAddress = row.value;
        break;
      case "mailFromDisplay":
        out.mailFromDisplay = row.value;
        break;
      case "mailSenderDomain":
        out.mailSenderDomain = row.value;
        break;
      case "translateEnabledLangs":
        out.translateEnabledLangs = decodeValue(row.value, []);
        break;
      case "translateBackendOrder":
        out.translateBackendOrder = decodeValue(
          row.value,
          DEFAULTS.translateBackendOrder,
        );
        break;
      case "translateRatePerMin":
        out.translateRatePerMin = decodeValue(
          row.value,
          DEFAULTS.translateRatePerMin,
        );
        break;
      case "translateGlossary":
        out.translateGlossary = decodeValue(row.value, []);
        break;
      case "translateDeeplPro":
        out.translateDeeplPro = row.value === "true";
        break;
      default:
        if (row.key in out) {
          (out as unknown as Record<string, string>)[row.key] = row.value;
        }
        break;
    }
  }
  const stored = rows.find((row) => row.key === "mailProvider")?.value;
  out.mailProvider = mailProviderOf(stored, out.mailWebhookUrl);
  return out;
}

/** The provider in force, given what (if anything) was stored. Before
 *  there was a provider there was only the webhook, so an instance that
 *  has a webhook and no stored provider keeps using it; a fresh one
 *  starts with SMTP. */
export function mailProviderOf(
  stored: string | undefined,
  webhookUrl: string,
): MailProvider {
  if (stored === "smtp" || stored === "post") return stored;
  return webhookUrl.trim() ? "post" : DEFAULTS.mailProvider;
}

/** Masked view for the admin API: secrets show only whether set. */
export function maskSettings(settings: Settings): Record<string, unknown> {
  const out: Record<string, unknown> = { ...settings };
  for (const key of MASKED_KEYS) {
    const v = settings[key];
    out[key] = v ? SECRET : "";
  }
  return out;
}

/** Persist a patch. Masked secret values are treated as "unchanged"
 *  (the UI sends the mask back when the field was not edited). */
export async function updateSettings(
  patch: Partial<Settings>,
): Promise<Settings> {
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if ((MASKED_KEYS as readonly string[]).includes(key) && value === SECRET) {
      continue;
    }
    const encoded =
      typeof value === "boolean"
        ? String(value)
        : typeof value === "number"
          ? JSON.stringify(value)
          : Array.isArray(value) || typeof value === "object"
            ? JSON.stringify(value)
            : String(value);
    await upsertSetting(key, encoded);
  }
  return getSettings();
}

/** A settings patch with its outgoing-mail fields checked: the provider
 *  is one of the two names, and the SMTP port a whole number in range —
 *  anything else (an emptied box included) falls back to the default. */
export function normalizeMailPatch(
  patch: Record<string, unknown>,
): Partial<Settings> {
  const out: Record<string, unknown> = { ...patch };
  if (
    "mailProvider" in out &&
    out.mailProvider !== "smtp" &&
    out.mailProvider !== "post"
  ) {
    throw new ServiceError(400, 'mail provider must be "smtp" or "post"');
  }
  if ("mailSmtpPort" in out) {
    const raw = out.mailSmtpPort;
    const port =
      typeof raw === "number" || (typeof raw === "string" && raw.trim() !== "")
        ? Number(raw)
        : NaN;
    out.mailSmtpPort = Number.isFinite(port)
      ? Math.min(65535, Math.max(1, Math.trunc(port)))
      : DEFAULTS.mailSmtpPort;
  }
  return out as Partial<Settings>;
}
