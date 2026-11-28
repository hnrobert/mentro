/** Reading the expiry out of a JWT access token, on the client. The
 *  token is only inspected, never trusted for anything but "how much
 *  longer will the server accept it" — the server decides access. */

/** The token's payload; null when it is not a JWT with a JSON payload. */
function claimsOf(token: string): { exp?: unknown; iat?: unknown } | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
}

/** When `exp` is in milliseconds since the epoch; null when the token
 *  is not a JWT with a numeric `exp`. */
export function accessTokenExpiry(token: string): number | null {
  const { exp } = claimsOf(token) ?? {};
  return typeof exp === "number" ? exp * 1000 : null;
}

/** Replace an access token this many seconds before it actually
 *  expires, so that a request sent now is not refused on arrival. */
export const REFRESH_AHEAD_SEC = 30;

/** Whether the token is good for at least `withinSec` more seconds —
 *  never more than half of its life, so a token that lives less than
 *  twice the window is still left alone for a while. A token whose
 *  expiry cannot be read counts as good: the server will say so if it
 *  is not. */
export function accessTokenFresh(
  token: string,
  now: number = Date.now(),
  withinSec: number = REFRESH_AHEAD_SEC,
): boolean {
  const expiry = accessTokenExpiry(token);
  if (expiry === null) return true;
  const { iat } = claimsOf(token) ?? {};
  const lifetime =
    typeof iat === "number" ? (expiry - iat * 1000) / 2 : Infinity;
  return expiry - now > Math.min(withinSec * 1000, lifetime);
}
