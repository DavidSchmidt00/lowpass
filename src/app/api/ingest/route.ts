import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { analyzeAndProposeIngest, validateHttpUrl } from "@/lib/discover";
import { createFeed, updatePreferences } from "@/lib/newscope";
import { saveSettings, upsertWebFeed } from "@/lib/store";
import { getInternalWebFeedUrl, makeWebFeedSlug } from "@/lib/webfeed";

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      url?: string;
      sentiment?: "like" | "dislike";
      note?: string;
    };

    if (!body.url || typeof body.url !== "string") {
      return NextResponse.json(
        { error: "Bitte eine gültige URL angeben." },
        { status: 400 }
      );
    }

    const sentiment = body.sentiment === "dislike" ? "dislike" : "like";
    const proposal = await analyzeAndProposeIngest(
      body.url,
      sentiment,
      typeof body.note === "string" ? body.note : undefined
    );

    return NextResponse.json({ proposal });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Analyse fehlgeschlagen.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      applyFeed?: boolean;
      feedTitle?: string;
      feedUrl?: string;
      applyWebFeed?: boolean;
      webFeedTitle?: string;
      webFeedBlogUrl?: string;
      webFeedLinkPrefix?: string;
      applyProfile?: boolean;
      proposedProfile?: string;
      applyStyle?: boolean;
      proposedStyle?: string;
    };

    const applied = {
      feed: false,
      webFeed: false,
      profile: false,
      style: false,
    };

    if (body.applyFeed) {
      if (typeof body.feedUrl !== "string" || !body.feedUrl.trim()) {
        return NextResponse.json(
          { error: "Feed-URL ist erforderlich." },
          { status: 400 }
        );
      }
      const parsedFeed = validateHttpUrl(body.feedUrl);
      const feedTitle =
        body.feedTitle?.trim() || parsedFeed.hostname.replace(/^www\./, "");
      await createFeed(feedTitle, parsedFeed.toString());
      applied.feed = true;
    } else if (body.applyWebFeed) {
      if (typeof body.webFeedBlogUrl !== "string" || !body.webFeedBlogUrl.trim()) {
        return NextResponse.json(
          { error: "Blog-URL für den Blog-Watcher ist erforderlich." },
          { status: 400 }
        );
      }
      const parsedBlog = validateHttpUrl(body.webFeedBlogUrl);
      const slug = makeWebFeedSlug(parsedBlog.toString());
      const title =
        body.webFeedTitle?.trim() || parsedBlog.hostname.replace(/^www\./, "");
      upsertWebFeed({
        slug,
        title,
        blogUrl: parsedBlog.toString(),
        ...(body.webFeedLinkPrefix?.trim()
          ? { linkPrefix: body.webFeedLinkPrefix.trim() }
          : {}),
        createdAt: new Date().toISOString(),
      });
      await createFeed(title, getInternalWebFeedUrl(slug));
      applied.webFeed = true;
    }

    if (body.applyProfile) {
      if (
        typeof body.proposedProfile !== "string" ||
        !body.proposedProfile.trim()
      ) {
        return NextResponse.json(
          { error: "Profiltext ist erforderlich." },
          { status: 400 }
        );
      }
      await updatePreferences(body.proposedProfile.trim().slice(0, 1000), true);
      applied.profile = true;
    }

    if (body.applyStyle) {
      if (
        typeof body.proposedStyle !== "string" ||
        !body.proposedStyle.trim()
      ) {
        return NextResponse.json(
          { error: "Stilprofil-Text ist erforderlich." },
          { status: 400 }
        );
      }
      saveSettings({ briefingStyle: body.proposedStyle.trim().slice(0, 600) });
      applied.style = true;
    }

    return NextResponse.json({
      ok: true,
      applied,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Aktionen konnten nicht angewendet werden.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
