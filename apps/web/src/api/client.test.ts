import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  api,
  apiBlobProgress,
  clearAuth,
  loadAuth,
  saveAuth,
} from "./client";

// --- the browser, in miniature ----------------------------------------------
// The client touches the browser through localStorage, fetch,
// navigator.locks, one window event and XMLHttpRequest. Every test
// scripts what the server answers.

const HOUR = 3600;

const b64url = (value: object): string =>
  Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

/** A token shaped like the server's, good for `sec` more seconds. */
const token = (sec: number): string =>
  `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ exp: Math.floor(Date.now() / 1000) + sec })}.signature`;

const store = new Map<string, string>();
let bus: EventTarget;
let unauthorized: number;

/** Node ships Web Locks; a test that wants the secure-origin path
 *  lends them to the client. */
const webLocks = typeof navigator === "undefined" ? undefined : navigator.locks;

/** What one call of fetch looked like. */
interface Call {
  path: string;
  auth: string | null;
  body: string | null;
}
const calls: Call[] = [];

/** The server's answer to a request. */
type Route = (init: RequestInit) => Response | Promise<Response>;
const routes = new Map<string, Route>();

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

async function fetchStub(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const path = new URL(input, "http://mentro.test").pathname;
  calls.push({
    path,
    auth: new Headers(init.headers).get("authorization"),
    body: typeof init.body === "string" ? init.body : null,
  });
  const route = routes.get(path);
  if (!route) throw new Error(`no route for ${path}`);
  return route(init);
}

const to = (path: string): Call[] => calls.filter((c) => c.path === path);
/** The refresh token each refresh presented, in order. */
const refreshTokens = (): string[] =>
  to("/api/auth/refresh").map((c) => {
    const body = JSON.parse(c.body ?? "{}") as { refreshToken?: string };
    return body.refreshToken ?? "";
  });

/** A route that answers 200 only to `bearer`, 401 to anything else —
 *  what the server does once the token it is shown has expired. */
const onlyWith =
  (bearer: string, body: unknown): Route =>
  (init) =>
    new Headers(init.headers).get("authorization") === `Bearer ${bearer}`
      ? json(200, body)
      : json(401, { error: "token expired" });

/** The server exchanging a token: a new pair, valid for an hour. */
const exchange =
  (refreshToken: string): Route =>
  () =>
    json(200, { accessToken: token(HOUR), refreshToken });

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Enough of XMLHttpRequest for a download: each `send` answers itself
 *  with the next entry of `downloads`. */
class FakeXHR {
  static sent: FakeXHR[] = [];
  status = 0;
  response: Blob | null = null;
  responseType = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onprogress: ((event: { loaded: number; total: number }) => void) | null =
    null;
  private auth: string | null = null;

  get bearer(): string | null {
    return this.auth;
  }
  open(): void {}
  setRequestHeader(name: string, value: string): void {
    if (name === "authorization") this.auth = value;
  }
  send(): void {
    FakeXHR.sent.push(this);
    const answer = downloads.shift();
    queueMicrotask(() => {
      if (!answer) {
        this.onerror?.();
        return;
      }
      [this.status, this.response] = answer;
      this.onload?.();
    });
  }
}
let downloads: Array<[number, Blob | null]> = [];
const download = (): Promise<Blob> =>
  apiBlobProgress("/api/export/1/file", () => undefined);

beforeEach(() => {
  store.clear();
  calls.length = 0;
  routes.clear();
  FakeXHR.sent = [];
  downloads = [];
  bus = new EventTarget();
  unauthorized = 0;
  bus.addEventListener("mentro:unauthorized", () => {
    unauthorized += 1;
  });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  });
  vi.stubGlobal("window", bus);
  // an http:// address: no Web Locks there, the client is on its own
  vi.stubGlobal("navigator", { locks: undefined });
  vi.stubGlobal("fetch", fetchStub);
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Ways a refresh fails without the server having said anything about
 *  the session. */
const outages: Array<[string, Route]> = [
  ["the proxy answers 502", () => json(502, { error: "bad gateway" })],
  ["nobody answers", () => Promise.reject(new TypeError("Failed to fetch"))],
];

describe("keeping the session alive", () => {
  it("without a session nothing is refreshed; the request just goes out", async () => {
    routes.set("/api/auth/mail-status", () =>
      json(200, { mailEnabled: false }),
    );

    expect(await api("/api/auth/mail-status")).toEqual({
      mailEnabled: false,
    });
    expect(to("/api/auth/mail-status")[0].auth).toBeNull();
    expect(to("/api/auth/refresh")).toHaveLength(0);
  });

  it("a 401 without a session is just a 401", async () => {
    routes.set("/api/assets", () => json(401, { error: "unauthorized" }));

    await expect(api("/api/assets")).rejects.toMatchObject({ status: 401 });
    expect(to("/api/auth/refresh")).toHaveLength(0);
    expect(unauthorized).toBe(0);
  });

  it("the requests of a page share one refresh when the token has expired", async () => {
    const next = token(HOUR);
    saveAuth({ accessToken: token(-60), refreshToken: "r1" });
    const gate = deferred();
    routes.set("/api/auth/refresh", async () => {
      await gate.promise;
      return json(200, { accessToken: next, refreshToken: "r2" });
    });
    routes.set("/api/groups", onlyWith(next, { groups: [] }));
    routes.set("/api/assets", onlyWith(next, { assets: [] }));

    const both = Promise.all([api("/api/groups"), api("/api/assets")]);
    gate.resolve();
    expect(await both).toEqual([{ groups: [] }, { assets: [] }]);

    expect(refreshTokens()).toEqual(["r1"]);
    expect(to("/api/groups")[0].auth).toBe(`Bearer ${next}`);
    expect(to("/api/assets")[0].auth).toBe(`Bearer ${next}`);
    expect(loadAuth()?.refreshToken).toBe("r2");
  });

  it("a request whose token expired on the way is sent again with the new one", async () => {
    const stale = token(HOUR);
    const next = token(HOUR + 5);
    saveAuth({ accessToken: stale, refreshToken: "r1" });
    routes.set("/api/auth/refresh", () =>
      json(200, { accessToken: next, refreshToken: "r2" }),
    );
    routes.set("/api/assets", onlyWith(next, { assets: [] }));

    expect(await api("/api/assets")).toEqual({ assets: [] });
    expect(to("/api/assets").map((c) => c.auth)).toEqual([
      `Bearer ${stale}`,
      `Bearer ${next}`,
    ]);
    expect(refreshTokens()).toEqual(["r1"]);
  });

  it.skipIf(!webLocks)(
    "two tabs take turns: the second finds the token replaced and sends nothing",
    async () => {
      vi.stubGlobal("navigator", { locks: webLocks });
      // Two copies of the module stand in for two tabs: apart from the
      // lock and localStorage they share nothing.
      vi.resetModules();
      const tabA = await import("./client");
      vi.resetModules();
      const tabB = await import("./client");
      const next = token(HOUR);
      tabA.saveAuth({ accessToken: token(-60), refreshToken: "r1" });
      const gate = deferred();
      routes.set("/api/auth/refresh", async () => {
        await gate.promise;
        return json(200, { accessToken: next, refreshToken: "r2" });
      });
      routes.set("/api/assets", onlyWith(next, { assets: [] }));

      const both = Promise.all([
        tabA.api("/api/assets"),
        tabB.api("/api/assets"),
      ]);
      gate.resolve();
      expect(await both).toEqual([{ assets: [] }, { assets: [] }]);

      expect(refreshTokens()).toEqual(["r1"]);
      expect(to("/api/assets").map((c) => c.auth)).toEqual([
        `Bearer ${next}`,
        `Bearer ${next}`,
      ]);
    },
  );

  it.each(outages)(
    "a refresh that cannot be completed keeps the session: %s",
    async (_name, answer) => {
      const stale = token(-60);
      saveAuth({ accessToken: stale, refreshToken: "r1" });
      routes.set("/api/auth/refresh", answer);
      routes.set("/api/assets", () => json(401, { error: "token expired" }));

      await expect(api("/api/assets")).rejects.toMatchObject({ status: 401 });
      // once before the request, once after its 401 — and then it stops
      expect(to("/api/auth/refresh")).toHaveLength(2);
      expect(loadAuth()).toEqual({ accessToken: stale, refreshToken: "r1" });
      expect(unauthorized).toBe(0);
    },
  );

  it("a refresh the server refuses ends the session at once", async () => {
    saveAuth({ accessToken: token(-60), refreshToken: "r1" });
    routes.set("/api/auth/refresh", () =>
      json(401, { error: "invalid refresh token" }),
    );
    routes.set("/api/assets", () => json(401, { error: "unauthorized" }));

    await expect(api("/api/assets")).rejects.toMatchObject({ status: 401 });
    expect(to("/api/auth/refresh")).toHaveLength(1);
    expect(loadAuth()).toBeNull();
    expect(unauthorized).toBe(1);
  });

  it("a sign-out while the refresh is out is not undone", async () => {
    saveAuth({ accessToken: token(-60), refreshToken: "r1" });
    routes.set("/api/auth/refresh", async () => {
      // the user signed out in this tab meanwhile
      clearAuth();
      return json(200, { accessToken: token(HOUR), refreshToken: "r2" });
    });
    routes.set("/api/assets", () => json(401, { error: "unauthorized" }));

    await expect(api("/api/assets")).rejects.toMatchObject({ status: 401 });
    expect(loadAuth()).toBeNull();
    expect(unauthorized).toBe(0);
  });
});

describe("downloads with progress", () => {
  it("replaces an expired token before the first request", async () => {
    const next = token(HOUR);
    const file = new Blob(["pdf"]);
    saveAuth({ accessToken: token(-60), refreshToken: "r1" });
    downloads = [[200, file]];
    routes.set("/api/auth/refresh", exchange("r2"));

    expect(await download()).toBe(file);
    expect(FakeXHR.sent.map((x) => x.bearer)).toEqual([`Bearer ${next}`]);
  });

  it("starts over with the new token when the token expired on the way", async () => {
    const stale = token(HOUR);
    const next = token(HOUR + 5);
    const file = new Blob(["pdf"]);
    saveAuth({ accessToken: stale, refreshToken: "r1" });
    downloads = [
      [401, null],
      [200, file],
    ];
    routes.set("/api/auth/refresh", () =>
      json(200, { accessToken: next, refreshToken: "r2" }),
    );

    expect(await download()).toBe(file);
    expect(FakeXHR.sent.map((x) => x.bearer)).toEqual([
      `Bearer ${stale}`,
      `Bearer ${next}`,
    ]);
    expect(refreshTokens()).toEqual(["r1"]);
  });

  it.each(outages)(
    "fails, and does not keep trying, when the refresh cannot be completed: %s",
    async (_name, answer) => {
      saveAuth({ accessToken: token(HOUR), refreshToken: "r1" });
      downloads = [
        [401, null],
        [401, null],
        [401, null],
      ];
      routes.set("/api/auth/refresh", answer);

      await expect(download()).rejects.toBeInstanceOf(ApiError);
      expect(FakeXHR.sent).toHaveLength(1);
      expect(to("/api/auth/refresh")).toHaveLength(1);
      expect(loadAuth()?.refreshToken).toBe("r1");
      expect(unauthorized).toBe(0);
    },
  );

  it("ends the session when the refresh is refused", async () => {
    saveAuth({ accessToken: token(HOUR), refreshToken: "r1" });
    downloads = [[401, null]];
    routes.set("/api/auth/refresh", () =>
      json(401, { error: "invalid refresh token" }),
    );

    await expect(download()).rejects.toMatchObject({ status: 401 });
    expect(loadAuth()).toBeNull();
    expect(unauthorized).toBe(1);
  });
});
