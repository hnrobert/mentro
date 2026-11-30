/** API client: bearer auth with a refresh that is shared by every
 *  request of the page, replaced ahead of expiry, and never mistaken
 *  for a lost session when the server merely fails to answer. */

import { accessTokenFresh } from "./token";

const STORE_KEY = "mentro.auth";

export interface StoredAuth {
  accessToken: string;
  refreshToken: string;
}

export function loadAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as StoredAuth) : null;
  } catch {
    return null;
  }
}

export function saveAuth(auth: StoredAuth): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(auth));
}

export function clearAuth(): void {
  localStorage.removeItem(STORE_KEY);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// --- keeping the session alive ----------------------------------------------

/** Token endpoints answer 401 on their own account (bad credentials, a
 *  dead refresh token): running them through a refresh would mask that
 *  or loop. Every other authed call — /api/auth/me and the password
 *  change included — goes through `authedFetch`. */
const TOKEN_ENDPOINTS =
  /^\/api\/auth\/(login|register|verify|refresh|logout)\b/;

/**
 * - "refreshed"     a new access token is stored, send the request again;
 * - "signed-out"    the server rejected the refresh token: the session is over;
 * - "unavailable"   the refresh could not be completed (no answer, 5xx,
 *                   rate limit) — the session is kept, only this request fails.
 */
type RefreshOutcome = "refreshed" | "signed-out" | "unavailable";

/** Exchange the refresh token for a new session. `stale` is the token
 *  that just failed; if it is no longer the stored one, another request
 *  or tab has already refreshed and there is nothing left to do. */
async function exchangeToken(stale: string): Promise<RefreshOutcome> {
  const auth = loadAuth();
  if (!auth?.refreshToken) return "signed-out";
  if (auth.refreshToken !== stale) return "refreshed";
  let res: Response;
  try {
    res = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: stale }),
    });
  } catch {
    return "unavailable";
  }
  // Only the server's own refusal ends the session. Anything else — a
  // proxy's 502 while the app restarts, a rate limit — is trouble, not
  // an expired session.
  if (res.status === 401) return "signed-out";
  if (!res.ok) return "unavailable";
  try {
    const next = (await res.json()) as StoredAuth;
    // Signed out in this tab while the request was out: do not undo it.
    if (!loadAuth()) return "signed-out";
    saveAuth(next);
    return "refreshed";
  } catch {
    return "unavailable";
  }
}

const REFRESH_LOCK = "mentro.refresh";
let refreshInFlight: Promise<RefreshOutcome> | null = null;

/** One refresh at a time. The requests of a page that all found the
 *  access token expired wait for the same exchange instead of each
 *  sending the same token — the second arrival would be taken for a
 *  stolen token. Where the browser has Web Locks, tabs take turns too:
 *  the next one finds the token already replaced and sends nothing. */
function refreshSession(staleToken: string): Promise<RefreshOutcome> {
  if (!refreshInFlight) {
    const exchange = async (): Promise<RefreshOutcome> => {
      // Web Locks exist only in secure contexts (https, localhost).
      if (!navigator.locks) return exchangeToken(staleToken);
      return navigator.locks.request(REFRESH_LOCK, () =>
        exchangeToken(staleToken),
      );
    };
    refreshInFlight = exchange().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/** The stored session with an access token that will still be valid
 *  when the request reaches the server; the token is replaced first
 *  when it is about to expire. null when signed out. */
async function liveAuth(): Promise<StoredAuth | null> {
  const auth = loadAuth();
  if (!auth) return null;
  if (accessTokenFresh(auth.accessToken)) return auth;
  const outcome = await refreshSession(auth.refreshToken);
  // Refused by the server: the session is over, and the page is told now.
  if (outcome === "signed-out") expireSession();
  // "unavailable" falls through with the token it has: the request
  // may still go through, or fails on its own.
  return loadAuth();
}

/** The session really is over: forget it, and tell the shell — which
 *  shows the way to the login page — only if there was one to lose. */
function expireSession(): void {
  const hadSession = loadAuth()?.accessToken != null;
  clearAuth();
  if (hadSession) {
    window.dispatchEvent(new CustomEvent("mentro:unauthorized"));
  }
}

/** `fetch` with the bearer token attached, and one refresh-and-retry
 *  when the server answers 401 because the token expired while the
 *  request was on its way. For requests that are not JSON bodies
 *  (uploads, files); JSON calls go through `api`. */
export async function authedFetch(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<Response> {
  const auth = TOKEN_ENDPOINTS.test(path) ? loadAuth() : await liveAuth();
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(auth?.accessToken
        ? { authorization: `Bearer ${auth.accessToken}` }
        : {}),
      ...init.headers,
    },
  });
  if (res.status === 401 && retry && !TOKEN_ENDPOINTS.test(path)) {
    const outcome = await refreshSession(auth?.refreshToken ?? "");
    if (outcome === "refreshed") return authedFetch(path, init, false);
    if (outcome === "signed-out") expireSession();
  }
  return res;
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const res = await authedFetch(
    path,
    {
      ...options,
      headers: {
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...options.headers,
      },
    },
    retry,
  );
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* keep status message */
    }
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}

/** Authed binary fetch (thumbnails/previews); <img> cannot send the
 * bearer header, so callers turn the blob into an object URL. */
export async function apiBlob(path: string, retry = true): Promise<Blob> {
  const res = await authedFetch(path, {}, retry);
  if (!res.ok) throw new ApiError(res.status, `HTTP ${res.status}`);
  return res.blob();
}

/** apiBlob with transfer progress (XHR onprogress; the server sets
 * content-length on artifact routes so totals are known). */
export async function apiBlobProgress(
  path: string,
  onProgress: (loaded: number, total: number) => void,
  retry = true,
): Promise<Blob> {
  const auth = await liveAuth();
  return new Promise<Blob>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", path);
    xhr.responseType = "blob";
    if (auth?.accessToken) {
      xhr.setRequestHeader("authorization", `Bearer ${auth.accessToken}`);
    }
    xhr.onprogress = (e) => {
      if (e.lengthComputable || e.total > 0) {
        onProgress(e.loaded, e.total);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response as Blob);
      } else if (xhr.status === 401 && retry) {
        // Expired on the way: the download starts over once the token
        // is replaced. Without a new token — the session is over, or
        // the server could not be reached for the exchange — this
        // request just fails.
        refreshSession(auth?.refreshToken ?? "")
          .then((outcome) => {
            if (outcome === "signed-out") expireSession();
            if (outcome !== "refreshed") throw new ApiError(401, "HTTP 401");
            return apiBlobProgress(path, onProgress, false);
          })
          .then(resolve, reject);
      } else {
        reject(new ApiError(xhr.status, `HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, "network error"));
    xhr.send();
  });
}

/** The signed-in user as the server describes them — the same shape
 *  comes back from login, register and /api/auth/me. */
export interface Me {
  id: string;
  username: string;
  role: string;
  enabled: boolean;
  /** Account preferences; null = never stored, follow this browser. */
  locale: string | null;
  theme: string | null;
  email: string | null;
  emailVerified: boolean;
}

export interface AuthResponse extends StoredAuth {
  user: Me;
}

export async function login(
  username: string,
  password: string,
): Promise<AuthResponse> {
  const body = await api<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  saveAuth({ accessToken: body.accessToken, refreshToken: body.refreshToken });
  return body;
}

export interface RegisterResponse {
  user: Me;
  accessToken?: string;
  refreshToken?: string;
  status: "created" | "verify" | "pending";
}

export async function register(
  username: string,
  password: string,
  email?: string,
): Promise<RegisterResponse> {
  const body = await api<RegisterResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, password, email: email || undefined }),
  });
  if (body.accessToken && body.refreshToken) {
    saveAuth({
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
    });
  }
  return body;
}

export async function verifyEmail(
  username: string,
  code: string,
): Promise<RegisterResponse> {
  const body = await api<RegisterResponse>("/api/auth/verify", {
    method: "POST",
    body: JSON.stringify({ username, code }),
  });
  if (body.accessToken && body.refreshToken) {
    saveAuth({
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
    });
  }
  return body;
}

/** Public: what the sign-in page shows. `registrationOpen` is false
 *  once the admin closed registration (but true while there is no user). */
export async function mailStatus(): Promise<{
  registrationOpen: boolean;
  mailEnabled: boolean;
  requireApproval: boolean;
}> {
  return api("/api/auth/mail-status");
}

export async function logout(): Promise<void> {
  const auth = loadAuth();
  // Dropped here first, so a refresh that answers late cannot bring it back.
  clearAuth();
  if (auth?.refreshToken) {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: auth.refreshToken }),
    }).catch(() => undefined);
  }
}

export interface UploadOutcome {
  name: string;
  storedPath: string;
  unpackedFiles: number;
  unpackedBytes: number;
  unpackError?: string;
}

/** Upload files into the asset pool (multipart); archives auto-unpack. */
export async function uploadFiles(files: File[]): Promise<UploadOutcome[]> {
  const form = new FormData();
  for (const f of files) form.append("files", f, f.name);
  const res = await authedFetch("/api/upload", { method: "POST", body: form });
  if (!res.ok)
    throw new ApiError(res.status, `upload failed (HTTP ${res.status})`);
  const body = (await res.json()) as { uploaded: UploadOutcome[] };
  return body.uploaded;
}

// --- AI assistant (SSE) ----------------------------------------------------

export interface AssistantSource {
  i: number;
  unitId: string;
  assetId: string;
  ordinal: number;
  unitType: string;
  fileName: string;
  title: string | null;
}

export interface AssistantHandlers {
  onDelta: (text: string) => void;
  onSources?: (sources: AssistantSource[]) => void;
}

/**
 * POST /api/assistant and consume its SSE stream. Deltas and the
 * terminal sources event go to the handlers; resolves at [DONE].
 * Throws ApiError for non-2xx (e.g. 501 LLM not configured) or when the
 * stream carries an {"error"} event.
 */
export async function assistantStream(
  body: Record<string, unknown>,
  handlers: AssistantHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const doFetch = (): Promise<Response> =>
    authedFetch(
      "/api/assistant",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal,
      },
      false, // the single refresh-and-retry is done right below
    );
  let res = await doFetch();
  if (res.status === 401) {
    const outcome = await refreshSession(loadAuth()?.refreshToken ?? "");
    if (outcome === "signed-out") expireSession();
    // refreshed or unavailable: try once more with whatever is stored
    res = await doFetch();
  }
  if (!res.ok || !res.body) {
    let message = `HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string; hint?: string };
      if (data.error)
        message = data.hint ? `${data.error}（${data.hint}）` : data.error;
    } catch {
      /* keep status line */
    }
    throw new ApiError(res.status, message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") return;
      try {
        const ev = JSON.parse(payload) as {
          delta?: string;
          sources?: AssistantSource[];
          error?: string;
        };
        if (ev.error) throw new ApiError(502, ev.error);
        if (ev.delta) handlers.onDelta(ev.delta);
        if (ev.sources && handlers.onSources) handlers.onSources(ev.sources);
      } catch (err) {
        if (err instanceof ApiError) throw err;
        /* skip malformed line */
      }
    }
  }
}
