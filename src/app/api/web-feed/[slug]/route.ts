import { NextResponse } from "next/server";
import { getWebFeedBySlug } from "@/lib/store";
import { buildRssXml, extractBlogPosts } from "@/lib/webfeed";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const cfg = getWebFeedBySlug(slug);
  if (!cfg) {
    return NextResponse.json({ error: "Web feed not found" }, { status: 404 });
  }

  try {
    const posts = await extractBlogPosts(cfg.blogUrl, cfg.linkPrefix);
    const xml = buildRssXml(cfg, posts);
    return new NextResponse(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate web feed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
