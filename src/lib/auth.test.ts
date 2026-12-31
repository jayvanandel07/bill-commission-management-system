import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SignJWT } from "jose";

const mocks = vi.hoisted(() => ({
  cookieGet: vi.fn(),
  cookieSet: vi.fn(),
  cookieDelete: vi.fn(),
  userFindUnique: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: mocks.cookieGet,
    set: mocks.cookieSet,
    delete: mocks.cookieDelete,
  })),
}));

vi.mock("./prisma", () => ({
  prisma: { user: { findUnique: mocks.userFindUnique } },
}));

import {
  MAX_PASSWORD_LENGTH,
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  getSession,
  hashPassword,
  requireApiAdmin,
  requireApiAuth,
  setSessionCookie,
  shouldUseSecureCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
} from "./auth";

const DEV_KEY = new TextEncoder().encode("dev-only-insecure-secret-change-in-production-32b");
const samplePayload: SessionPayload = {
  userId: "user-1",
  companyId: "comp-1",
  email: "admin@harborbooks.in",
  name: "Admin User",
  role: "ADMIN",
  tokenVersion: 0,
};

const originalSecret = process.env.SESSION_SECRET;
const originalForceSecure = process.env.FORCE_SECURE_COOKIE;

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.SESSION_SECRET;
  delete process.env.FORCE_SECURE_COOKIE;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  if (originalSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSecret;
  if (originalForceSecure === undefined) delete process.env.FORCE_SECURE_COOKIE;
  else process.env.FORCE_SECURE_COOKIE = originalForceSecure;
});

describe("password hashing and bounds", () => {
  it("hashes and verifies matching, non-matching, empty, and max-length passwords", async () => {
    const hash1 = await hashPassword("secret-pass-123");
    const hash2 = await hashPassword("secret-pass-123");
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword("secret-pass-123", hash1)).toBe(true);
    expect(await verifyPassword("wrong-pass", hash1)).toBe(false);

    const emptyHash = await hashPassword("");
    expect(await verifyPassword("", emptyHash)).toBe(true);
    expect(await verifyPassword(" ", emptyHash)).toBe(false);

    const atMax = "a".repeat(MAX_PASSWORD_LENGTH);
    const maxHash = await hashPassword(atMax);
    expect(await verifyPassword(atMax, maxHash)).toBe(true);
  });

  it("rejects passwords exceeding MAX_PASSWORD_LENGTH", async () => {
    const tooLong = "a".repeat(MAX_PASSWORD_LENGTH + 1);
    await expect(hashPassword(tooLong)).rejects.toThrow(/128/);
    expect(await verifyPassword(tooLong, "not-even-a-hash")).toBe(false);
  });
});

describe("session JWT signing and verification", () => {
  it("round-trips ADMIN and OPERATOR payloads", async () => {
    const adminToken = await signSessionToken(samplePayload);
    expect(await verifySessionToken(adminToken)).toEqual(samplePayload);

    const opPayload: SessionPayload = { ...samplePayload, role: "OPERATOR", tokenVersion: 3 };
    const opToken = await signSessionToken(opPayload);
    expect(await verifySessionToken(opToken)).toEqual(opPayload);
  });

  it("rejects tokens signed with non-HS256 algorithms", async () => {
    const hs384Token = await new SignJWT({ ...samplePayload })
      .setProtectedHeader({ alg: "HS384" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(DEV_KEY);
    expect(await verifySessionToken(hs384Token)).toBeNull();
  });

  it("coerces unknown roles to OPERATOR and defaults missing email/name", async () => {
    const token = await new SignJWT({
      userId: "u1",
      companyId: "c1",
      role: "SUPERUSER",
      tokenVersion: 1,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(DEV_KEY);

    expect(await verifySessionToken(token)).toEqual({
      userId: "u1",
      companyId: "c1",
      email: "",
      name: "",
      role: "OPERATOR",
      tokenVersion: 1,
    });
  });

  it("rejects invalid, tampered, claim-incomplete, or invalid tokenVersion tokens", async () => {
    expect(await verifySessionToken("")).toBeNull();
    expect(await verifySessionToken("not-a-jwt")).toBeNull();

    const valid = await signSessionToken(samplePayload);
    expect(await verifySessionToken(`${valid}tamper`)).toBeNull();

    const badPayloads = [
      { userId: "u1", role: "ADMIN", tokenVersion: 0 },
      { userId: "u1", companyId: "c1", role: "ADMIN" },
      { userId: "u1", companyId: "c1", role: "ADMIN", tokenVersion: -1 },
      { userId: "u1", companyId: "c1", role: "ADMIN", tokenVersion: 1.5 },
      { userId: "u1", companyId: "c1", role: "ADMIN", tokenVersion: "0" },
    ];
    for (const p of badPayloads) {
      const tok = await new SignJWT(p)
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(DEV_KEY);
      expect(await verifySessionToken(tok)).toBeNull();
    }
  });

  it("rejects expired tokens and respects SESSION_SECRET override", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T00:00:00Z"));
    process.env.SESSION_SECRET = "custom-test-secret-with-at-least-32-bytes";

    const token = await signSessionToken(samplePayload);
    expect(await verifySessionToken(token)).toEqual(samplePayload);

    process.env.SESSION_SECRET = "another-secret-with-at-least-32-bytes!!";
    expect(await verifySessionToken(token)).toBeNull();

    process.env.SESSION_SECRET = "custom-test-secret-with-at-least-32-bytes";
    vi.setSystemTime(new Date("2026-12-09T00:00:00Z"));
    expect(await verifySessionToken(token)).toBeNull();
  });
});

describe("cookies and API auth guards", () => {
  it("derives secure flag strictly from runtime config and sets cookie flags", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(shouldUseSecureCookie()).toBe(false);
    await setSessionCookie("tok-1");
    expect(mocks.cookieSet).toHaveBeenCalledWith(SESSION_COOKIE_NAME, "tok-1", {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    process.env.FORCE_SECURE_COOKIE = "true";
    expect(shouldUseSecureCookie()).toBe(true);
    await setSessionCookie("tok-2");
    expect(mocks.cookieSet).toHaveBeenLastCalledWith(
      SESSION_COOKIE_NAME,
      "tok-2",
      expect.objectContaining({ httpOnly: true, sameSite: "lax", secure: true })
    );

    delete process.env.FORCE_SECURE_COOKIE;
    vi.stubEnv("NODE_ENV", "production");
    expect(shouldUseSecureCookie()).toBe(true);
    await setSessionCookie("tok-3");
    expect(mocks.cookieSet).toHaveBeenLastCalledWith(
      SESSION_COOKIE_NAME,
      "tok-3",
      expect.objectContaining({ httpOnly: true, sameSite: "lax", secure: true })
    );

    await clearSessionCookie();
    expect(mocks.cookieDelete).toHaveBeenCalledWith(SESSION_COOKIE_NAME);
  });

  it("validates cookie, token, active user, and tokenVersion in getSession", async () => {
    mocks.cookieGet.mockReturnValue(undefined);
    expect(await getSession()).toBeNull();

    mocks.cookieGet.mockReturnValue({ value: "bad-token" });
    expect(await getSession()).toBeNull();
    expect(mocks.userFindUnique).not.toHaveBeenCalled();

    const token = await signSessionToken(samplePayload);
    mocks.cookieGet.mockReturnValue({ value: token });

    mocks.userFindUnique.mockResolvedValueOnce(null);
    expect(await getSession()).toBeNull();

    mocks.userFindUnique.mockResolvedValueOnce({
      id: "user-1",
      companyId: "comp-1",
      email: "admin@harborbooks.in",
      name: "Admin User",
      role: "ADMIN",
      isActive: false,
      tokenVersion: 0,
    });
    expect(await getSession()).toBeNull();

    // Revoked tokenVersion is rejected
    mocks.userFindUnique.mockResolvedValueOnce({
      id: "user-1",
      companyId: "comp-1",
      email: "admin@harborbooks.in",
      name: "Admin User",
      role: "ADMIN",
      isActive: true,
      tokenVersion: 1,
    });
    expect(await getSession()).toBeNull();

    // Fresh DB values returned when active and tokenVersion matches
    mocks.userFindUnique.mockResolvedValueOnce({
      id: "user-1",
      companyId: "comp-2",
      email: "updated@harborbooks.in",
      name: "Updated Name",
      role: "OPERATOR",
      isActive: true,
      tokenVersion: 0,
    });
    expect(await getSession()).toEqual({
      userId: "user-1",
      companyId: "comp-2",
      email: "updated@harborbooks.in",
      name: "Updated Name",
      role: "OPERATOR",
      tokenVersion: 0,
    });
  });

  it("enforces authentication and ADMIN role in API guards", async () => {
    mocks.cookieGet.mockReturnValue(undefined);
    expect((await requireApiAuth()).error?.status).toBe(401);
    expect((await requireApiAdmin()).error?.status).toBe(401);

    const token = await signSessionToken(samplePayload);
    mocks.cookieGet.mockReturnValue({ value: token });

    mocks.userFindUnique.mockResolvedValue({
      id: "user-1",
      companyId: "comp-1",
      email: "op@harborbooks.in",
      name: "Operator",
      role: "OPERATOR",
      isActive: true,
      tokenVersion: 0,
    });
    expect((await requireApiAuth()).session?.role).toBe("OPERATOR");
    expect((await requireApiAdmin()).error?.status).toBe(403);

    mocks.userFindUnique.mockResolvedValue({
      id: "user-1",
      companyId: "comp-1",
      email: "admin@harborbooks.in",
      name: "Admin",
      role: "ADMIN",
      isActive: true,
      tokenVersion: 0,
    });
    expect((await requireApiAdmin()).session?.role).toBe("ADMIN");
  });
});

describe("SESSION_SECRET production validation", () => {
  it("throws on missing, empty, whitespace-only, or short secrets in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const value of [undefined, "", "   ", "a".repeat(31)]) {
      if (value === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = value;
      await expect(signSessionToken(samplePayload)).rejects.toThrow(/SESSION_SECRET/);
      await expect(verifySessionToken("any-token")).rejects.toThrow(/SESSION_SECRET/);
    }
  });

  it("allows valid 32-byte secret in prod and dev fallback outside prod", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.SESSION_SECRET = "x".repeat(32);
    expect(await verifySessionToken(await signSessionToken(samplePayload))).toEqual(samplePayload);

    for (const env of ["development", "test"]) {
      vi.stubEnv("NODE_ENV", env);
      delete process.env.SESSION_SECRET;
      expect(await verifySessionToken(await signSessionToken(samplePayload))).toEqual(samplePayload);
    }
  });
});
