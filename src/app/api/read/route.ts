import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getReadMap, markArticleRead } from "@/lib/store";

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ readMap: getReadMap() });
}

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { url?: string } | null;
  if (!body?.url?.trim()) {
    return NextResponse.json({ error: "url required" }, { status: 400 });
  }

  const readMap = markArticleRead(body.url);
  return NextResponse.json({ readMap });
}
