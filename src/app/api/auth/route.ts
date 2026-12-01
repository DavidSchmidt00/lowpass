import { NextResponse } from "next/server";
import {
  clearSessionCookieConfig,
  getSessionCookieConfig,
  verifyPassword,
} from "@/lib/auth";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!verifyPassword(body.password || "")) {
    return NextResponse.json({ error: "Falsches Passwort" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(getSessionCookieConfig());
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearSessionCookieConfig());
  return res;
}
