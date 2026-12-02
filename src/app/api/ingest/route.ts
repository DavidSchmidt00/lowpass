import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { analyzeAndProposeIngest, validateHttpUrl } from "@/lib/discover";
import { createFeed, updatePreferences } from "@/lib/newscope";
import { addReference, deleteReference, getReferences, saveSettings, upsertWebFeed } from "@/lib/store";
import type { ReferenceArticle } from "@/lib/types";
import { getInternalWebFeedUrl, makeWebFeedSlug } from "@/lib/webfeed";

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({ references: getReferences() });
}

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

    if (typeof body.url !== "string" || !body.url.trim()) {
      return NextResponse.json({ error: "URL ist erforderlich." }, { status: 400 });
    }

    try {
      validateHttpUrl(body.url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Ungültige URL.";
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    if (
      body.sentiment !== undefined &&
      body.sentiment !== "like" &&
      body.sentiment !== "dislike"
    ) {
      return NextResponse.json(
        { error: "Ungültiges Sentiment (erwartet 'like' oder 'dislike')." },
        { status: 400 }
      );
    }

    const sentiment = body.sentiment ?? "like";
    const proposal = await analyzeAndProposeIngest(body.url, sentiment, body.note);
    return NextResponse.json({ proposal });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Artikel-Analyse fehlgeschlagen.";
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
      saveReference?: boolean;
      reference?: Omit<ReferenceArticle, "id" | "addedAt">;
    };

    const applied = {
      feed: false,
      webFeed: false,
      profile: false,
      style: false,
      reference: false,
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

    if (body.saveReference) {
      if (
        !body.reference ||
        typeof body.reference.url !== "string" ||
        !body.reference.url.trim() ||
        typeof body.reference.title !== "string" ||
        !body.reference.title.trim()
      ) {
        return NextResponse.json(
          { error: "Referenzartikel benötigt mindestens URL und Titel." },
          { status: 400 }
        );
      }
      const parsedRefUrl = validateHttpUrl(body.reference.url);
      const cleanNote = body.reference.note?.trim();
      const ref: ReferenceArticle = {
        id: crypto.randomUUID(),
        url: parsedRefUrl.toString(),
        title: body.reference.title.trim(),
        source:
          body.reference.source?.trim() ||
          parsedRefUrl.hostname.replace(/^www\./, ""),
        sentiment: body.reference.sentiment === "dislike" ? "dislike" : "like",
        essence: body.reference.essence?.trim() || body.reference.title.trim(),
        ...(cleanNote ? { note: cleanNote } : {}),
        addedAt: new Date().toISOString(),
      };
      addReference(ref);
      applied.reference = true;
    }

    return NextResponse.json({
      ok: true,
      applied,
      references: getReferences(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Aktionen konnten nicht angewendet werden.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { error: "Referenz-ID ist erforderlich." },
        { status: 400 }
      );
    }

    const references = deleteReference(id);
    return NextResponse.json({ ok: true, references });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Referenz konnte nicht gelöscht werden.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
