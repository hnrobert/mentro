/** Auth domain: registration (first user becomes super_admin), login,
 *  refresh rotation, logout, password change. Token mechanics live in
 *  auth/tokens; this service composes them with user policy. */

import { randomInt } from "node:crypto";
import { ulid } from "ulid";
import { User } from "../db/entities";
import { getSettings } from "./settings.service";
import type { Config } from "../lib/config";
import {
  createSession,
  findUserById,
  revokeAllSessions,
  revokeOtherSessions,
  rotateSession,
  revokeSession,
  signAccessToken,
  type AuthUser,
} from "../auth/tokens";
import { hashPassword, verifyAlways } from "../auth/password";
import {
  countUsers,
  findUserByEmail,
  findUserByName,
  saveUser,
} from "../repositories/misc.repository";
import { ServiceError } from "../lib/errors";

const USERNAME_RE = /^[A-Za-z0-9_-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthDeps {
  config: Config;
  jwtSecret: Uint8Array;
}

/** The caller's own view of themselves (login / register / me). The
 *  account fields (preferences, email) ride along so the client can
 *  apply them without a second round trip. */
export function publicUser(u: User) {
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    enabled: u.enabled,
    locale: u.locale,
    theme: u.theme,
    email: u.email,
    emailVerified: u.emailVerified,
  };
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
}

async function issueTokens(user: User, deps: AuthDeps): Promise<IssuedTokens> {
  const auth: AuthUser = {
    id: user.id,
    role: user.role,
    username: user.username,
  };
  const accessToken = await signAccessToken(
    auth,
    deps.jwtSecret,
    deps.config.accessTtlSec,
  );
  const refreshToken = await createSession(user.id, deps.config.refreshTtlSec);
  return { accessToken, refreshToken };
}

export interface RegisterResult {
  user: ReturnType<typeof publicUser>;
  accessToken?: string;
  refreshToken?: string;
  /** "created" = immediate access; "verify" = code sent to email;
   *  "pending" = awaiting admin approval. */
  status: "created" | "verify" | "pending";
}

/** Whether a new account may be registered: unconditionally while there
 *  is no user at all (someone has to become the first admin), after that
 *  only while the admin keeps registration open. The sign-in page asks
 *  this to know whether to offer registration at all. */
export async function registrationOpen(): Promise<boolean> {
  return (await countUsers()) === 0 || (await getSettings()).allowRegistration;
}

export async function register(
  deps: AuthDeps,
  username: string | undefined,
  password: string | undefined,
  email?: string,
): Promise<RegisterResult> {
  if (!username || !USERNAME_RE.test(username)) {
    throw new ServiceError(400, "username must match [A-Za-z0-9_-]{3,32}");
  }
  if (typeof password !== "string" || password.length < 8) {
    throw new ServiceError(400, "password must be >= 8 chars");
  }
  if (email !== undefined && email !== "" && !EMAIL_RE.test(email)) {
    throw new ServiceError(400, "invalid email address");
  }

  const existing = await findUserByName(username);
  if (existing) {
    // An account still waiting for its email code holds no tokens yet:
    // repeating the registration sends a new code. The password must
    // match so a third party cannot redirect the pending verification.
    if (
      email &&
      !existing.emailVerified &&
      existing.verificationCode &&
      (await verifyAlways(existing.passwordHash, password))
    ) {
      return resendVerification(existing, email);
    }
    throw new ServiceError(409, "username taken");
  }

  const isFirst = (await countUsers()) === 0;
  if (!(await registrationOpen())) {
    throw new ServiceError(403, "registration disabled");
  }
  if (email && (await findUserByEmail(email))) {
    throw new ServiceError(409, "email already registered");
  }

  const settings = await getSettings();
  const mail = await import("./mail.service");
  const emailEnabled = email ? await mail.mailConfigured() : false;

  const user = await saveUser({
    id: ulid(),
    username,
    passwordHash: await hashPassword(password),
    role: isFirst ? "super_admin" : "user",
    lastLoginAt: new Date(),
    email: email || null,
    emailVerified: false,
    verificationCode: null,
    approvalStatus: null,
  } as User);

  // First user (super admin) always gets immediate access.
  if (isFirst) {
    user.emailVerified = true;
    user.approvalStatus = "approved";
    await saveUser(user);
    const tokens = await issueTokens(user, deps);
    return { user: publicUser(user), ...tokens, status: "created" };
  }

  // Email verification flow (only when email provided + mail configured).
  if (emailEnabled) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const sent = await mail.sendVerificationEmail(email!, code, username);
    if (sent) {
      user.verificationCode = code;
      await saveUser(user);
      return { user: publicUser(user), status: "verify" };
    }
  }

  // No email / mail not configured: check approval workflow.
  if (settings.requireApproval) {
    user.approvalStatus = "pending";
    await saveUser(user);
    return { user: publicUser(user), status: "pending" };
  }

  // No verification, no approval: immediate access.
  const tokens = await issueTokens(user, deps);
  return { user: publicUser(user), ...tokens, status: "created" };
}

/** Resend the registration code to an account that is still waiting
 *  for it. The address may be corrected as long as nobody else has it. */
async function resendVerification(
  user: User,
  email: string,
): Promise<RegisterResult> {
  const mail = await import("./mail.service");
  if (!(await mail.mailConfigured())) {
    throw new ServiceError(400, "email is not configured on this server");
  }
  const taken = await findUserByEmail(email);
  if (taken && taken.id !== user.id) {
    throw new ServiceError(409, "email already registered");
  }
  const code = String(randomInt(100000, 1000000));
  if (!(await mail.sendVerificationEmail(email, code, user.username))) {
    throw new ServiceError(502, "could not send the email, try again");
  }
  user.email = email;
  user.verificationCode = code;
  await saveUser(user);
  return { user: publicUser(user), status: "verify" };
}

/** Verify the 6-digit code; on success issue tokens (unless approval
 *  is required, in which case the account stays locked until approved). */
export async function verifyEmail(
  deps: AuthDeps,
  username: string,
  code: string,
): Promise<RegisterResult> {
  const user = await findUserByName(username);
  if (!user) throw new ServiceError(404, "user not found");
  if (user.emailVerified) throw new ServiceError(400, "already verified");
  if (!user.verificationCode || user.verificationCode !== code.trim()) {
    throw new ServiceError(400, "invalid verification code");
  }
  user.emailVerified = true;
  user.verificationCode = null;

  const settings = await getSettings();
  if (settings.requireApproval && user.approvalStatus !== "approved") {
    user.approvalStatus = user.approvalStatus ?? "pending";
    await saveUser(user);
    return { user: publicUser(user), status: "pending" };
  }

  user.approvalStatus = "approved";
  await saveUser(user);
  const tokens = await issueTokens(user, deps);
  return { user: publicUser(user), ...tokens, status: "created" };
}

/** Admin approves/rejects a pending user. */
export async function approveUser(
  userId: string,
  approve: boolean,
): Promise<void> {
  const user = await findUserById(userId);
  if (!user) throw new ServiceError(404, "user not found");
  if (user.role === "super_admin") {
    throw new ServiceError(400, "cannot approve/reject super_admin");
  }
  user.approvalStatus = approve ? "approved" : "rejected";
  await saveUser(user);
  if (!approve) {
    await revokeAllSessions(user.id);
  }
}

export async function login(
  deps: AuthDeps,
  username: string | undefined,
  password: string | undefined,
) {
  const user = username ? await findUserByName(username) : null;
  const ok = await verifyAlways(user?.passwordHash ?? null, password ?? "");
  if (!user || !ok || !user.enabled) {
    throw new ServiceError(401, "invalid credentials");
  }
  // A mailed code that was never entered keeps the account closed —
  // otherwise registering with an email would skip verification (and,
  // with it, the approval workflow that only starts afterwards).
  if (!user.emailVerified && user.verificationCode) {
    throw new ServiceError(
      403,
      "email not verified — register again with the same username, password and email to get a new code",
    );
  }
  if (user.approvalStatus === "pending") {
    throw new ServiceError(403, "account awaiting admin approval");
  }
  if (user.approvalStatus === "rejected") {
    throw new ServiceError(403, "account rejected");
  }
  user.lastLoginAt = new Date();
  await saveUser(user);
  return { user: publicUser(user), ...(await issueTokens(user, deps)) };
}

export async function refresh(
  deps: AuthDeps,
  refreshToken: string | undefined,
): Promise<{ accessToken: string; refreshToken: string }> {
  if (!refreshToken) throw new ServiceError(400, "refreshToken required");
  const rotated = await rotateSession(refreshToken, deps.config.refreshTtlSec);
  if (!rotated) throw new ServiceError(401, "invalid refresh token");
  const user = await findUserById(rotated.userId);
  if (!user || !user.enabled) {
    throw new ServiceError(401, "invalid refresh token");
  }
  const accessToken = await signAccessToken(
    { id: user.id, role: user.role, username: user.username },
    deps.jwtSecret,
    deps.config.accessTtlSec,
  );
  return { accessToken, refreshToken: rotated.refreshToken };
}

export async function logout(
  refreshToken: string | undefined,
): Promise<boolean> {
  return refreshToken ? revokeSession(refreshToken) : false;
}

export async function me(userId: string) {
  const user = await findUserById(userId);
  return { user: user ? publicUser(user) : null };
}

// --- account settings (self-service) ----------------------------------------

const LOCALES: readonly string[] = ["zh", "en"];
const THEMES: readonly string[] = ["light", "dark", "auto"];
/** A pending email change is valid for this long (matches the mail text). */
const EMAIL_CHANGE_TTL_MS = 15 * 60 * 1000;
/** Minimum gap between two codes, per user. */
const EMAIL_RESEND_COOLDOWN_MS = 60 * 1000;

export interface PreferencesPatch {
  locale?: string | null;
  theme?: string | null;
}

/** Validate a preferences patch. Absent keys are left untouched; `null`
 *  clears the preference. Returns the rejection message, or null. */
export function preferencesError(patch: PreferencesPatch): string | null {
  if (patch.locale != null && !LOCALES.includes(patch.locale)) {
    return "locale must be zh or en";
  }
  if (patch.theme != null && !THEMES.includes(patch.theme)) {
    return "theme must be light, dark or auto";
  }
  return null;
}

/** Store the caller's interface language / theme on the account. */
export async function updatePreferences(
  userId: string,
  patch: PreferencesPatch,
): Promise<void> {
  const invalid = preferencesError(patch);
  if (invalid) throw new ServiceError(400, invalid);
  const user = await findUserById(userId);
  if (!user) throw new ServiceError(401, "unauthorized");
  if (patch.locale !== undefined) user.locale = patch.locale;
  if (patch.theme !== undefined) user.theme = patch.theme;
  await saveUser(user);
}

/** Sign out every other device. Returns the number of sessions ended. */
export async function signOutOthers(
  userId: string,
  currentRefresh: string | undefined,
): Promise<number> {
  if (!currentRefresh) throw new ServiceError(400, "refreshToken required");
  return revokeOtherSessions(userId, currentRefresh);
}

function clearPendingEmail(user: User): void {
  user.pendingEmail = null;
  user.pendingEmailCode = null;
  user.pendingEmailAt = null;
}

/** Step 1 of an email change: send a confirmation code to the NEW
 *  address. The old address keeps working until the code is verified. */
export async function requestEmailChange(
  userId: string,
  newEmail: string | undefined,
): Promise<void> {
  const email = (newEmail ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    throw new ServiceError(400, "invalid email address");
  }
  const user = await findUserById(userId);
  if (!user) throw new ServiceError(401, "unauthorized");
  if (user.email && user.email.toLowerCase() === email) {
    throw new ServiceError(400, "this is already your email");
  }
  if (
    user.pendingEmailAt &&
    Date.now() - user.pendingEmailAt.getTime() < EMAIL_RESEND_COOLDOWN_MS
  ) {
    throw new ServiceError(
      429,
      "a code was just sent — wait a minute before requesting another",
    );
  }
  const mail = await import("./mail.service");
  if (!(await mail.mailConfigured())) {
    throw new ServiceError(400, "email is not configured on this server");
  }
  if (await findUserByEmail(email)) {
    throw new ServiceError(409, "email already registered");
  }
  const code = String(randomInt(100000, 1000000));
  if (!(await mail.sendEmailChangeCode(email, code, user.username))) {
    throw new ServiceError(502, "could not send the email, try again");
  }
  user.pendingEmail = email;
  user.pendingEmailCode = code;
  user.pendingEmailAt = new Date();
  await saveUser(user);
}

/** Step 2: verify the code that went to the new address. Returns the
 *  account's new email. */
export async function confirmEmailChange(
  userId: string,
  code: string | undefined,
): Promise<string> {
  const user = await findUserById(userId);
  if (!user) throw new ServiceError(401, "unauthorized");
  const issuedAt = user.pendingEmailAt?.getTime() ?? 0;
  if (
    !user.pendingEmail ||
    !user.pendingEmailCode ||
    user.pendingEmailCode !== (code ?? "").trim() ||
    Date.now() - issuedAt > EMAIL_CHANGE_TTL_MS
  ) {
    throw new ServiceError(400, "invalid or expired verification code");
  }
  // The address may have been taken while the code was in flight.
  const target = user.pendingEmail;
  clearPendingEmail(user);
  if (await findUserByEmail(target)) {
    await saveUser(user);
    throw new ServiceError(409, "email already registered");
  }
  user.email = target;
  user.emailVerified = true;
  await saveUser(user);
  return user.email;
}

export async function changePassword(
  userId: string,
  oldPassword: string | undefined,
  newPassword: string | undefined,
  refreshToken: string | undefined,
): Promise<void> {
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    throw new ServiceError(400, "password must be >= 8 chars");
  }
  const user = await findUserById(userId);
  if (!user) throw new ServiceError(401, "unauthorized");
  const ok = await verifyAlways(user.passwordHash, oldPassword ?? "");
  if (!ok) throw new ServiceError(403, "wrong password");
  user.passwordHash = await hashPassword(newPassword);
  await saveUser(user);
  if (refreshToken) await revokeOtherSessions(user.id, refreshToken);
}
