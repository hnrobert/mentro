/** Transactional email, sent the way the admin configured it: straight
 *  to an SMTP server, or as a POST to a webhook relay. Decided per send
 *  from the settings; while nothing usable is configured, mail counts as
 *  off and the email-verification step is skipped (see mail-config). */

import { randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { EmailPoster } from "email-poster";
import { getSettings } from "./settings.service";
import {
  fromHeader,
  resolveMailRoute,
  type PostRoute,
  type SmtpRoute,
} from "./mail-config";

export interface OutgoingMail {
  to: string;
  subject: string;
  /** The body, as HTML. */
  html: string;
}

/** One message over one connection: a transport is cheap to make and
 *  holds sockets otherwise. Bounded waits, so a host that never answers
 *  fails the request instead of hanging it. */
async function sendSmtp(route: SmtpRoute, mail: OutgoingMail): Promise<void> {
  const transport = nodemailer.createTransport({
    host: route.host,
    port: route.port,
    secure: route.secure,
    requireTLS: route.requireTLS,
    auth: route.auth ?? undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  try {
    await transport.sendMail({
      from: fromHeader(route),
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      messageId: route.senderDomain
        ? `<${randomBytes(12).toString("hex")}@${route.senderDomain}>`
        : undefined,
    });
  } finally {
    transport.close();
  }
}

async function sendPost(route: PostRoute, mail: OutgoingMail): Promise<void> {
  const poster = new EmailPoster({
    postUrl: route.url,
    preset: route.preset,
    fromAddress: fromHeader(route),
    ...(route.token
      ? { headers: { authorization: `Bearer ${route.token}` } }
      : {}),
  });
  await poster.send({ to: mail.to, subject: mail.subject, body: mail.html });
}

/** Send one mail through the configured route. Rejects when mail is not
 *  configured or the provider refuses it; the message says which. */
export async function sendMail(mail: OutgoingMail): Promise<void> {
  const route = resolveMailRoute(await getSettings());
  if (!route) throw new Error("mail is not configured");
  return route.provider === "smtp"
    ? sendSmtp(route, mail)
    : sendPost(route, mail);
}

export async function mailConfigured(): Promise<boolean> {
  return resolveMailRoute(await getSettings()) !== null;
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
 *  configuration or a provider error both return false). */
async function sendCodeMail(
  to: string,
  code: string,
  username: string,
  kind: keyof typeof CODE_MAILS,
): Promise<boolean> {
  const copy = CODE_MAILS[kind];
  try {
    await sendMail({
      to,
      subject: `${copy.subject}: ${code}`,
      html: `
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
    console.warn(`[mail] ${kind} send failed: ${reason(err)}`);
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

/** The admin's "Send test": a short mail that says it is one. Rejects
 *  when mail is not configured or the provider refuses it. */
export async function sendTestMail(to: string): Promise<void> {
  const s = await getSettings();
  await sendMail({
    to,
    subject: `Mail test from ${s.mailFromDisplay.trim() || "Mentro"} / 邮件测试`,
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:32px;border:1px solid #e5e7eb;border-radius:12px">
        <h2 style="margin:0 0 16px;font-size:18px;color:#111">Mentro 邮件测试 / Test email</h2>
        <p style="color:#555;font-size:14px">这是一封测试邮件。收到它，说明发信配置工作正常。</p>
        <p style="color:#555;font-size:14px">This is a test email sent from Mentro's mail settings. If you received it, outgoing mail is working.</p>
      </div>
    `,
  });
}

function reason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
