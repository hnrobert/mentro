/** Transactional email via the email-poster library (webhook relay —
 *  no SMTP). Configured through admin settings; empty webhook URL =
 *  email disabled and the verification step is skipped. */

import { EmailPoster, isEmailPosterError } from "email-poster";
import { getSettings } from "./settings.service";

/** Build a configured poster from current settings; null when email is
 *  not configured (webhook URL or from-address empty). */
async function poster(): Promise<EmailPoster | null> {
  const s = await getSettings();
  if (!s.mailWebhookUrl.trim() || !s.mailFromAddress.trim()) return null;
  return new EmailPoster({
    postUrl: s.mailWebhookUrl.trim(),
    preset: (s.mailPreset || "generic") as "generic",
    fromAddress: s.mailFromAddress.trim(),
  });
}

export async function mailConfigured(): Promise<boolean> {
  return (await poster()) !== null;
}

/** Wording per purpose. Subject and heading are bilingual; the body is
 *  Chinese, as are all transactional mails. */
const CODE_MAILS = {
  register: {
    subject: "Mentro 验证码 / Verification Code",
    heading: "Mentro 注册验证",
    ask: "您的验证码是：",
  },
  "change-email": {
    subject: "Mentro 邮箱验证码 / Verification Code",
    heading: "Mentro 更换邮箱",
    ask: "您正在将账号邮箱更换为此地址，验证码是：",
  },
} as const;

/** Send a 6-digit code email. Returns true on success (a missing mail
 *  configuration or a relay error both return false). */
async function sendCodeMail(
  to: string,
  code: string,
  username: string,
  kind: keyof typeof CODE_MAILS,
): Promise<boolean> {
  const p = await poster();
  if (!p) return false;
  const copy = CODE_MAILS[kind];
  try {
    await p.send({
      to,
      subject: `${copy.subject}: ${code}`,
      body: `
        <div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:32px;border:1px solid #e5e7eb;border-radius:12px">
          <h2 style="margin:0 0 16px;font-size:18px;color:#111">${copy.heading}</h2>
          <p style="color:#555;font-size:14px">您好 <strong>${username}</strong>，</p>
          <p style="color:#555;font-size:14px">${copy.ask}</p>
          <div style="text-align:center;margin:24px 0">
            <span style="display:inline-block;padding:12px 32px;border:1px solid #d1d5db;border-radius:8px;font-size:28px;font-weight:700;letter-spacing:8px;color:#111">${code}</span>
          </div>
          <p style="color:#888;font-size:12px">此验证码 15 分钟内有效。如非本人操作请忽略此邮件。</p>
        </div>
      `,
    });
    return true;
  } catch (err) {
    if (isEmailPosterError(err)) {
      console.warn(
        `[mail] ${kind} send failed: ${err.code} ${err.detail ?? ""}`,
      );
    } else {
      console.warn(`[mail] ${kind} send failed: ${String(err)}`);
    }
    return false;
  }
}

/** Registration: send the 6-digit verification code. */
export function sendVerificationEmail(
  to: string,
  code: string,
  username: string,
): Promise<boolean> {
  return sendCodeMail(to, code, username, "register");
}

/** Account settings: confirm a new address with a 6-digit code. */
export function sendEmailChangeCode(
  to: string,
  code: string,
  username: string,
): Promise<boolean> {
  return sendCodeMail(to, code, username, "change-email");
}
