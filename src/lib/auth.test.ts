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
  prisma: {
    user: {
      findUnique: mocks.userFindUnique,
    },
  },
}));

import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  getSession,
  hashPassword,
  requireApiAdmin,
  requireApiAuth,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
} from "./auth";

const samplePayload: SessionPayload = {
  userId: "user-1",
  companyId: "comp-1",
  email: "admin@harborbooks.in",
  name: "Admin User",
  role: "ADMIN",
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

describe("password hashing", () => {
  it("hashes and verifies matching, non-matching, and empty passwords with unique salts", async () => {
    const hash1 = await hashPassword("secret-pass-123");
    const hash2 = await hashPassword("secret-pass-123");

    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword("secret-pass-123", hash1)).toBe(true);
    expect(await verifyPassword("wrong-pass", hash1)).toBe(false);

    const emptyHash = await hashPassword("");
    expect(await verifyPassword("", emptyHash)).toBe(true);
    expect(await verifyPassword(" ", emptyHash)).toBe(false);
  });
});

describe("session JWT signing and verification", () => {
  it("round-trips ADMIN and OPERATOR payloads", async () => {
    const adminToken = await signSessionToken(samplePayload);
    expect(await verifySessionToken(adminToken)).toEqual(samplePayload);

    const opPayload: SessionPayload = { ...samplePayload, role: "OPERATOR" };
    const opToken = await signSessionToken(opPayload);
    expect(await verifySessionToken(opToken)).toEqual(opPayload);
  });

  it("coerces unknown role values to OPERATOR and defaults missing email/name to empty strings", async () => {
    const key = new TextEncoder().encode("dev-only-insecure-secret-change-in-production-32b");
    const token = await new SignJWT({
      userId: "u1",
      companyId: "c1",
      role: "SUPERUSER",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);

    expect(await verifySessionToken(token)).toEqual({
      userId: "u1",
      companyId: "c1",
      email: "",
      name: "",
      role: "OPERATOR",
    });
  });

  it("returns null for invalid, empty, tampered, or claim-incomplete tokens", async () => {
    expect(await verifySessionToken("")).toBeNull();
    expect(await verifySessionToken("not-a-jwt")).toBeNull();

    const valid = await signSessionToken(samplePayload);
    expect(await verifySessionToken(`${valid}tamper`)).toBeNull();

    const key = new TextEncoder().encode("dev-only-insecure-secret-change-in-production-32b");
    const missingClaim = await new SignJWT({ userId: "u1", role: "ADMIN" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);
    expect(await verifySessionToken(missingClaim)).toBeNull();
  });

  it("rejects expired tokens and respects SESSION_SECRET override", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T00:00:00Z"));
    process.env.SESSION_SECRET = "custom-test-secret-with-at-least-32-bytes";

    const token = await signSessionToken(samplePayload);
    expect(await verifySessionToken(token)).toEqual(samplePayload);

    // Different secret fails verification
    process.env.SESSION_SECRET = "another-secret-with-at-least-32-bytes!!";
    expect(await verifySessionToken(token)).toBeNull();

    // Original secret fails after 7d expiration
    process.env.SESSION_SECRET = "custom-test-secret-with-at-least-32-bytes";
    vi.setSystemTime(new Date("2026-12-09T00:00:00Z"));
    expect(await verifySessionToken(token)).toBeNull();
  });
});

describe("cookies and API auth guards", () => {
  it("sets and clears the session cookie with expected security flags", async () => {
    await setSessionCookie("tok-1");
    expect(mocks.cookieSet).toHaveBeenCalledWith(SESSION_COOKIE_NAME, "tok-1", {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    await setSessionCookie("tok-2", true);
    expect(mocks.cookieSet).toHaveBeenLastCalledWith(
      SESSION_COOKIE_NAME,
      "tok-2",
      expect.objectContaining({ secure: true })
    );

    process.env.FORCE_SECURE_COOKIE = "true";
    await setSessionCookie("tok-3", false);
    expect(mocks.cookieSet).toHaveBeenLastCalledWith(
      SESSION_COOKIE_NAME,
      "tok-3",
      expect.objectContaining({ secure: true })
    );

    await clearSessionCookie();
    expect(mocks.cookieDelete).toHaveBeenCalledWith(SESSION_COOKIE_NAME);
  });

  it("validates cookie, token, and active DB user in getSession", async () => {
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
    });
    expect(await getSession()).toBeNull();

    // Returns fresh DB values rather than stale JWT claims
    mocks.userFindUnique.mockResolvedValueOnce({
      id: "user-1",
      companyId: "comp-2",
      email: "updated@harborbooks.in",
      name: "Updated Name",
      role: "OPERATOR",
      isActive: true,
    });
    expect(await getSession()).toEqual({
      userId: "user-1",
      companyId: "comp-2",
      email: "updated@harborbooks.in",
      name: "Updated Name",
      role: "OPERATOR",
    });
  });

  it("enforces authentication and ADMIN role in requireApiAuth and requireApiAdmin", async () => {
    mocks.cookieGet.mockReturnValue(undefined);
    const unauth = await requireApiAuth();
    expect(unauth.error?.status).toBe(401);
    const unauthAdmin = await requireApiAdmin();
    expect(unauthAdmin.error?.status).toBe(401);

    const token = await signSessionToken(samplePayload);
    mocks.cookieGet.mockReturnValue({ value: token });

    mocks.userFindUnique.mockResolvedValue({
      id: "user-1",
      companyId: "comp-1",
      email: "op@harborbooks.in",
      name: "Operator",
      role: "OPERATOR",
      isActive: true,
    });
    const opAuth = await requireApiAuth();
    expect(opAuth.session?.role).toBe("OPERATOR");
    const forbidden = await requireApiAdmin();
    expect(forbidden.error?.status).toBe(403);

    mocks.userFindUnique.mockResolvedValue({
      id: "user-1",
      companyId: "comp-1",
      email: "admin@harborbooks.in",
      name: "Admin",
      role: "ADMIN",
      isActive: true,
    });
    const adminAuth = await requireApiAdmin();
    expect(adminAuth.session?.role).toBe("ADMIN");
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

  it("allows a valid 32-byte secret in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.SESSION_SECRET = "x".repeat(32);

    const token = await signSessionToken(samplePayload);
    expect(await verifySessionToken(token)).toEqual(samplePayload);
  });

  it("falls back to the dev secret when unset or blank outside production", async () => {
    for (const env of ["development", "test"]) {
      vi.stubEnv("NODE_ENV", env);
      for (const value of [undefined, "", "   "]) {
        if (value === undefined) delete process.env.SESSION_SECRET;
        else process.env.SESSION_SECRET = value;

        const token = await signSessionToken(samplePayload);
        expect(await verifySessionToken(token)).toEqual(samplePayload);
      }
    }
  });
});
