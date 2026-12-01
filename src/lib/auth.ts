import crypto from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "briefing_session";

function getSecret(): string | null {
  return process.env.DASHBOARD_PASSWORD?.trim() || null;
}

function signToken(secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update("ai-news-briefing-authenticated-v1")
    .digest("hex");
}

export function isAuthEnabled(): boolean {
  return Boolean(getSecret());
}

export async function isAuthenticated(): Promise<boolean> {
  const secret = getSecret();
  if (!secret) return true;
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return false;
  const expected = signToken(secret);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyPassword(input: string): boolean {
  const secret = getSecret();
  if (!secret) return true;
  const a = Buffer.from(input);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getSessionCookieConfig() {
  const secret = getSecret() || "";
  return {
    name: COOKIE_NAME,
    value: signToken(secret),
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  };
}

export function clearSessionCookieConfig() {
  return {
    name: COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}
