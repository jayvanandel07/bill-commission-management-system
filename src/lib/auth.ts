import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "./prisma";

export const SESSION_COOKIE_NAME = "harborbooks_session";
export const MAX_PASSWORD_LENGTH = 128;
const DEV_ONLY_SESSION_SECRET = "dev-only-insecure-secret-change-in-production-32b";
const MIN_SESSION_SECRET_BYTES = 32;
const encoder = new TextEncoder();

export interface SessionPayload {
  userId: string;
  companyId: string;
  email: string;
  name: string;
  role: UserRole;
  tokenVersion: number;
}

function getSecretKey(): Uint8Array {
  const configured = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (!configured) {
      throw new Error("SESSION_SECRET environment variable must be set in production.");
    }
    if (encoder.encode(configured).byteLength < MIN_SESSION_SECRET_BYTES) {
      throw new Error(
        `SESSION_SECRET must be at least ${MIN_SESSION_SECRET_BYTES} bytes in production.`
      );
    }
    return encoder.encode(configured);
  }
  return encoder.encode(configured || DEV_ONLY_SESSION_SECRET);
}

export function shouldUseSecureCookie(): boolean {
  return (
    process.env.FORCE_SECURE_COOKIE === "true" ||
    process.env.NODE_ENV === "production"
  );
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`);
  }
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (password.length > MAX_PASSWORD_LENGTH) return false;
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  const secretKey = getSecretKey();
  try {
    const { payload } = await jwtVerify(token, secretKey, { algorithms: ["HS256"] });
    if (
      !payload.userId ||
      !payload.companyId ||
      !payload.role ||
      typeof payload.tokenVersion !== "number" ||
      !Number.isInteger(payload.tokenVersion) ||
      payload.tokenVersion < 0
    ) {
      return null;
    }
    return {
      userId: String(payload.userId),
      companyId: String(payload.companyId),
      email: String(payload.email ?? ""),
      name: String(payload.name ?? ""),
      role: payload.role === "ADMIN" ? "ADMIN" : "OPERATOR",
      tokenVersion: payload.tokenVersion,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const decoded = await verifySessionToken(token);
  if (!decoded) return null;

  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    select: {
      id: true,
      companyId: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      tokenVersion: true,
    },
  });
  if (!user || !user.isActive || user.tokenVersion !== decoded.tokenVersion) return null;

  return {
    userId: user.id,
    companyId: user.companyId,
    email: user.email,
    name: user.name,
    role: user.role,
    tokenVersion: user.tokenVersion,
  };
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function requireApiAuth(): Promise<
  { session: SessionPayload; error?: never } | { session?: never; error: NextResponse }
> {
  const session = await getSession();
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session };
}

export async function requireApiAdmin(): Promise<
  { session: SessionPayload; error?: never } | { session?: never; error: NextResponse }
> {
  const auth = await requireApiAuth();
  if (auth.error) return auth;
  if (auth.session.role !== "ADMIN") {
    return {
      error: NextResponse.json(
        { error: "Forbidden: Admin privileges required" },
        { status: 403 }
      ),
    };
  }
  return auth;
}
