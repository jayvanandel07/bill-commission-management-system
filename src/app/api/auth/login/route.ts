import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  MAX_PASSWORD_LENGTH,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import {
  LOGIN_IP_EMAIL_MAX,
  LOGIN_IP_MAX,
  LOGIN_WINDOW_MS,
  checkRateLimit,
  getClientIp,
  resetRateLimit,
} from "@/lib/rate-limit";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please enter a valid email and password." }, { status: 400 });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const ip = getClientIp(req.headers);
    const ipKey = `login:ip:${ip}`;
    const ipEmailKey = `login:ip_email:${ip}:${email}`;

    const ipLimit = checkRateLimit(ipKey, LOGIN_IP_MAX, LOGIN_WINDOW_MS);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error: "Too many login attempts. Please try again later.",
          retryAfterSeconds: ipLimit.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const ipEmailLimit = checkRateLimit(ipEmailKey, LOGIN_IP_EMAIL_MAX, LOGIN_WINDOW_MS);
    if (!ipEmailLimit.allowed) {
      return NextResponse.json(
        {
          error: "Too many login attempts. Please try again later.",
          retryAfterSeconds: ipEmailLimit.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(ipEmailLimit.retryAfterSeconds) },
        }
      );
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    resetRateLimit(ipEmailKey);

    const token = await signSessionToken({
      userId: user.id,
      companyId: user.companyId,
      email: user.email,
      name: user.name,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });
    await setSessionCookie(token);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Failed to sign in." }, { status: 500 });
  }
}
