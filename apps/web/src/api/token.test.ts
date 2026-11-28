import { describe, expect, it } from "vitest";
import {
  accessTokenExpiry,
  accessTokenFresh,
  REFRESH_AHEAD_SEC,
} from "./token";

const b64url = (value: object): string =>
  Buffer.from(JSON.stringify(value), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** A token shaped like the ones the server signs. */
const token = (claims: object): string =>
  `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(claims)}.signature`;

const NOW = 1_800_000_000_000; // some instant
const sec = (n: number) => n * 1000;

describe("accessTokenExpiry", () => {
  it("reads `exp` in milliseconds", () => {
    expect(accessTokenExpiry(token({ exp: NOW / 1000 }))).toBe(NOW);
  });

  it("survives base64url characters in the payload (a username with - or _)", () => {
    const t = token({ uname: "a-b_c>?+/", exp: 123 });
    expect(accessTokenExpiry(t)).toBe(123_000);
  });

  it("is null for anything that is not a JWT with a numeric exp", () => {
    expect(accessTokenExpiry("")).toBeNull();
    expect(accessTokenExpiry("not-a-token")).toBeNull();
    expect(accessTokenExpiry("a.b")).toBeNull();
    expect(accessTokenExpiry(`${b64url({})}.${b64url({})}.x`)).toBeNull();
    expect(accessTokenExpiry(token({ exp: "soon" }))).toBeNull();
    expect(accessTokenExpiry(token({ exp: 12.5 }))).toBe(12_500);
  });
});

describe("accessTokenFresh", () => {
  const t = token({ exp: NOW / 1000 + 60 });

  it("is fresh while more than the leeway is left", () => {
    expect(accessTokenFresh(t, NOW, 30)).toBe(true);
  });

  it("is not fresh inside the leeway, or after expiry", () => {
    expect(accessTokenFresh(t, NOW + sec(31), 30)).toBe(false);
    expect(accessTokenFresh(t, NOW + sec(61), 30)).toBe(false);
  });

  it("treats a token without a readable expiry as fresh: the server decides", () => {
    expect(accessTokenFresh("garbage", NOW)).toBe(true);
    expect(accessTokenFresh("", NOW)).toBe(true);
  });

  it("replaces a token a little before it actually expires", () => {
    const justAbout = token({ exp: NOW / 1000 + REFRESH_AHEAD_SEC });
    expect(accessTokenFresh(justAbout, NOW)).toBe(false);
    const plenty = token({ exp: NOW / 1000 + REFRESH_AHEAD_SEC + 1 });
    expect(accessTokenFresh(plenty, NOW)).toBe(true);
  });

  it("waits no longer than half the token's life", () => {
    // 30 seconds ahead would leave this token never fresh
    const short = token({ iat: NOW / 1000, exp: NOW / 1000 + 6 });
    expect(accessTokenFresh(short, NOW + sec(2))).toBe(true);
    expect(accessTokenFresh(short, NOW + sec(3))).toBe(false);
    const hour = token({ iat: NOW / 1000, exp: NOW / 1000 + 3600 });
    expect(accessTokenFresh(hour, NOW + sec(3600 - 31))).toBe(true);
    expect(accessTokenFresh(hour, NOW + sec(3600 - 30))).toBe(false);
  });
});
