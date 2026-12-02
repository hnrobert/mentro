/** Self-service account API: preferences, the email-change flow,
 *  session control and the account's recent searches. All of it is for
 *  the signed-in user only. */

import { api, loadAuth, type Me } from "./client";

export interface PreferencesPatch {
  locale?: string | null;
  theme?: string | null;
}

/** Store interface language / theme on the account. */
export function updatePreferences(patch: PreferencesPatch): Promise<void> {
  return api("/api/me/preferences", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** One of the account's recent searches. */
export interface SearchHistoryEntry {
  id: string;
  query: string;
}

/** The account's recent searches, newest first. */
export function fetchSearchHistory(): Promise<SearchHistoryEntry[]> {
  return api<{ entries?: SearchHistoryEntry[] }>("/api/me/search-history").then(
    (res) => res.entries ?? [],
  );
}

/** Keep a search — back to the top if it was there already. Answers
 *  with the list as it stands now. */
export function recordSearch(query: string): Promise<SearchHistoryEntry[]> {
  return api<{ entries: SearchHistoryEntry[] }>("/api/me/search-history", {
    method: "POST",
    body: JSON.stringify({ query }),
  }).then((res) => res.entries);
}

/** Forget one search (the ✕ on a row). */
export function removeSearch(id: string): Promise<void> {
  return api(`/api/me/search-history/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Forget them all — Settings' "Clear search history". */
export function clearSearchHistory(): Promise<void> {
  return api("/api/me/search-history", { method: "DELETE" });
}

/** Change the password. The refresh token names this device, so every
 *  other device is signed out by the server. */
export function changePassword(
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  return api("/api/auth/password", {
    method: "POST",
    body: JSON.stringify({
      oldPassword,
      newPassword,
      refreshToken: loadAuth()?.refreshToken,
    }),
  });
}

/** Step 1: a 6-digit code goes to the new address. */
export function requestEmailChange(email: string): Promise<void> {
  return api("/api/me/email", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/** Step 2: confirm the code; resolves with the account's new email. */
export function confirmEmailChange(code: string): Promise<string> {
  return api<{ ok: true; email: string }>("/api/me/email/confirm", {
    method: "POST",
    body: JSON.stringify({ code }),
  }).then((res) => res.email);
}

/** Sign out every other device; resolves with how many were ended. */
export function signOutOtherDevices(): Promise<number> {
  return api<{ revoked: number }>("/api/me/sessions/revoke-others", {
    method: "POST",
    body: JSON.stringify({ refreshToken: loadAuth()?.refreshToken }),
  }).then((res) => res.revoked);
}

export type { Me };
