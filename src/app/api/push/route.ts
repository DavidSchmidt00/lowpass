import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getVapidPublicKey, sendTestPush } from "@/lib/push";
import {
  deletePushSubscription,
  getPushSubscriptions,
  upsertPushSubscription,
} from "@/lib/store";

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    publicKey: getVapidPublicKey(),
    subscriptionCount: getPushSubscriptions().length,
  });
}

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    endpoint?: string;
    expirationTime?: number | null;
    keys?: { p256dh?: string; auth?: string };
  } | null;

  if (!body?.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
    return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });
  }

  const subs = upsertPushSubscription({
    endpoint: body.endpoint,
    expirationTime: body.expirationTime ?? null,
    keys: {
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
    },
    userAgent: req.headers.get("user-agent") || undefined,
    createdAt: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true, subscriptionCount: subs.length });
}

export async function DELETE(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (!body?.endpoint) {
    return NextResponse.json({ error: "endpoint required" }, { status: 400 });
  }

  const subs = deletePushSubscription(body.endpoint);
  return NextResponse.json({ ok: true, subscriptionCount: subs.length });
}

export async function PUT(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  const result = await sendTestPush(body?.endpoint);
  return NextResponse.json(result);
}
