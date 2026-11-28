import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { ulid } from "ulid";
import {
  In,
  IsNull,
  LessThan,
  Not,
  Repository,
  type EntityManager,
} from "typeorm";
import { AppDataSource } from "../db/data-source";
import { User, UserSession } from "../db/entities";
import { serializedTx } from "../db/tx";

export interface AuthUser {
  id: string;
  role: string;
  username: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function signAccessToken(
  user: AuthUser,
  secret: Uint8Array,
  ttlSec: number,
): Promise<string> {
  return new SignJWT({ role: user.role, uname: user.username })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${ttlSec}s`)
    .sign(secret);
}

export async function verifyAccessToken(
  token: string,
  secret: Uint8Array,
): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret);
    if (!payload.sub || typeof payload.role !== "string") return null;
    // The signature proves authenticity; the DB stays AUTHORITATIVE for
    // enabled/role/username so admin changes (promote/demote/disable)
    // take effect on the very next request — no forced re-login. One
    // indexed PK read on local SQLite, same load-per-request philosophy
    // as the ACL resolver.
    const user = await AppDataSource.getRepository(User).findOneBy({
      id: payload.sub,
    });
    if (!user || !user.enabled) return null;
    return { id: user.id, role: user.role, username: user.username };
  } catch {
    return null;
  }
}

export function newRefreshToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** How long a token that has just been exchanged may be presented once
 *  more. The requests of one browser can leave with the same token —
 *  several calls of one page, two tabs — and the second arrives after
 *  the first has already exchanged it; a retry whose answer was lost
 *  does the same a moment later. Short all the same: inside this
 *  window a stolen token would still be honoured, so it only has to
 *  cover a racing request or a quick retry, not a person coming back
 *  later. */
export const ROTATE_GRACE_MS = 30_000;

/** How long a session row outlives its expiry. It is history by then —
 *  a refresh presents its hash and is refused all the same — but the
 *  chain of a sign-in stays visible for a while. */
const SESSION_HISTORY_MS = 30 * 24 * 60 * 60 * 1000;

const sessionRepo = (): Repository<UserSession> =>
  AppDataSource.getRepository(UserSession);

/** Drop the user's sessions that expired longer ago than the history
 *  keeps. Rotation adds a row per refresh; this is what bounds the
 *  table. The chain walks tolerate the gap: a link to a row that no
 *  longer exists ends the walk there. */
async function purgeExpiredSessions(
  manager: EntityManager,
  userId: string,
): Promise<void> {
  await manager.getRepository(UserSession).delete({
    userId,
    expiresAt: LessThan(new Date(Date.now() - SESSION_HISTORY_MS)),
  });
}

/** Insert a session and return its id and refresh token. */
async function insertSession(
  manager: EntityManager,
  userId: string,
  ttlSec: number,
  parentId: string | null,
): Promise<{ id: string; refreshToken: string }> {
  const refreshToken = newRefreshToken();
  const id = ulid();
  await manager.getRepository(UserSession).insert({
    id,
    userId,
    refreshHash: sha256(refreshToken),
    expiresAt: new Date(Date.now() + ttlSec * 1000),
    parentId,
  });
  await purgeExpiredSessions(manager, userId);
  return { id, refreshToken };
}

/** A sign-in: a session that starts its own login chain. */
export async function createSession(
  userId: string,
  ttlSec: number,
): Promise<string> {
  return (await insertSession(AppDataSource.manager, userId, ttlSec, null))
    .refreshToken;
}

/** Every session of the login chain that `startId` belongs to: up to
 *  the sign-in, then down again through everything it was exchanged
 *  for. A parent link that leads to a row that no longer exists ends
 *  the upward walk there. */
async function loginChainIds(
  manager: EntityManager,
  startId: string,
): Promise<string[]> {
  const rows = (await manager.query(
    `WITH RECURSIVE up(id, parent_id) AS (
       SELECT id, parent_id FROM user_sessions WHERE id = ?
       UNION ALL
       SELECT s.id, s.parent_id FROM user_sessions s JOIN up ON s.id = up.parent_id
     ),
     tree(id) AS (
       SELECT id FROM up
       WHERE parent_id IS NULL OR parent_id NOT IN (SELECT id FROM up)
       UNION ALL
       SELECT s.id FROM user_sessions s JOIN tree t ON s.parent_id = t.id
     )
     SELECT DISTINCT id FROM tree`,
    [startId],
  )) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

/** End a login chain: revoke its sessions that are still live. Returns
 *  how many. Rows that were revoked earlier keep their timestamp. */
async function revokeLoginChain(
  manager: EntityManager,
  startId: string,
): Promise<number> {
  const ids = await loginChainIds(manager, startId);
  if (ids.length === 0) return 0;
  const res = await manager
    .getRepository(UserSession)
    .update({ id: In(ids), revokedAt: IsNull() }, { revokedAt: new Date() });
  return res.affected ?? 0;
}

export interface RotatedSession {
  userId: string;
  refreshToken: string;
}

/** Exchange a refresh token for a new one.
 *
 *  - live token: retired, and a successor linked to it is created;
 *  - retired within the grace window: the caller raced another request
 *    of the same browser and gets a successor of its own;
 *  - anything else (unknown, expired, retired earlier) is null. A
 *    token used again after the grace window is the theft signal: the
 *    login chain it belongs to is revoked, so whoever holds it has to
 *    sign in again — on that sign-in only; other devices are other
 *    chains.
 *
 * One serialized transaction, so two exchanges of the same token never
 * both find it live. */
export async function rotateSession(
  refresh: string,
  ttlSec: number,
): Promise<RotatedSession | null> {
  const hash = sha256(refresh);
  return serializedTx(async (m) => {
    const repo = m.getRepository(UserSession);
    const found = await repo.findOne({
      where: { refreshHash: hash },
      order: { createdAt: "DESC" },
    });
    if (!found || found.expiresAt.getTime() < Date.now()) return null;

    if (!found.revokedAt) {
      await repo.update({ id: found.id }, { revokedAt: new Date() });
      const next = await insertSession(m, found.userId, ttlSec, found.id);
      return { userId: found.userId, refreshToken: next.refreshToken };
    }

    if (Date.now() - found.revokedAt.getTime() <= ROTATE_GRACE_MS) {
      // Honoured only while an exchange of it actually happened: a
      // successor that is still live. A token revoked by a sign-out has
      // none, and stays dead.
      const successor = await repo.findOne({
        where: { parentId: found.id, revokedAt: IsNull() },
        order: { createdAt: "DESC" },
      });
      if (!successor) return null;
      const next = await insertSession(m, found.userId, ttlSec, found.id);
      return { userId: found.userId, refreshToken: next.refreshToken };
    }

    await revokeLoginChain(m, found.id);
    return null;
  });
}

/** Sign out: end the login chain of this token — the token, and
 *  whatever it was exchanged for if a refresh raced the sign-out. */
export async function revokeSession(refresh: string): Promise<boolean> {
  const hash = sha256(refresh);
  return serializedTx(async (m) => {
    const repo = m.getRepository(UserSession);
    const found = await repo.findOne({ where: { refreshHash: hash } });
    if (!found) return false;
    await repo.update(
      { id: found.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    await revokeLoginChain(m, found.id);
    return true;
  });
}

/** Sign out of the other devices: revoke every still-live session of
 *  the user outside the login chain of `keepRefresh`. The chain is
 *  this sign-in — its exchanges, and the successors a racing tab of
 *  the same browser received. Returns how many were revoked. */
export async function revokeOtherSessions(
  userId: string,
  keepRefresh: string,
): Promise<number> {
  return serializedTx(async (m) => {
    const repo = m.getRepository(UserSession);
    const keep = await repo.findOne({
      where: { refreshHash: sha256(keepRefresh) },
    });
    const keepIds = keep ? await loginChainIds(m, keep.id) : [];
    const res = await repo.update(
      keep
        ? { userId, id: Not(In(keepIds)), revokedAt: IsNull() }
        : { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return res.affected ?? 0;
  });
}

/** Revoke every still-live session of the user (other devices included). */
export async function revokeAllSessions(userId: string): Promise<void> {
  await sessionRepo().update(
    { userId, revokedAt: IsNull() },
    { revokedAt: new Date() },
  );
}

export async function findUserById(id: string): Promise<User | null> {
  return AppDataSource.getRepository(User).findOneBy({ id });
}
