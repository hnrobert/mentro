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

/** Send a verification-code email. Returns true on success. */
export async function sendVerificationEmail(
  to: string,
  code: string,
  username: string,
): Promise<boolean> {
  const p = await poster();
  if (!p) return false;
  try {
    await p.send({
      to,
      subject: `Mentro 验证码 / Verification Code: ${code}`,
      body: `
        <div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:32px;border:1px solid #e5e7eb;border-radius:12px">
          <h2 style="margin:0 0 16px;font-size:18px;color:#111">Mentro 注册验证</h2>
          <p style="color:#555;font-size:14px">您好 <strong>${username}</strong>，</p>
          <p style="color:#555;font-size:14px">您的验证码是：</p>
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
        `[mail] verification send failed: ${err.code} ${err.detail ?? ""}`,
      );
    } else {
      console.warn(`[mail] verification send failed: ${String(err)}`);
    }
    return false;
  }
}
