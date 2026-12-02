import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import {
  createFeed,
  deleteFeed,
  fetchFeedNow,
  fetchFeeds,
  getPreferences,
  toggleFeed,
  updatePreferences,
} from "@/lib/newscope";
import { deleteWebFeed, getSettings, saveSettings } from "@/lib/store";
import { appendRssHubAccessKey, getRssHubBaseUrl } from "@/lib/rsshub";
import type { AppSettings } from "@/lib/types";

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [preferences, feeds] = await Promise.all([
      getPreferences(),
      fetchFeeds(),
    ]);
    return NextResponse.json({
      preferences,
      feeds,
      settings: getSettings(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load setup";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      preferenceSummary?: string;
      preferenceEnabled?: boolean;
      settings?: Partial<AppSettings>;
    };

    if (typeof body.preferenceSummary === "string") {
      await updatePreferences(
        body.preferenceSummary,
        body.preferenceEnabled !== false
      );
    }

    const updatedSettings = body.settings
      ? saveSettings(body.settings)
      : getSettings();

    return NextResponse.json({ ok: true, settings: updatedSettings });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save setup";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      title?: string;
      url?: string;
      fetchIntervalMinutes?: number;
    };
    if (!body.url?.trim()) {
      return NextResponse.json({ error: "Feed URL required" }, { status: 400 });
    }
    const rsshubBase = getRssHubBaseUrl();
    const rawUrl = body.url.trim();
    const finalUrl =
      rsshubBase && rawUrl.startsWith(rsshubBase)
        ? appendRssHubAccessKey(rawUrl)
        : rawUrl;
    await createFeed(
      body.title?.trim() || finalUrl,
      finalUrl,
      body.fetchIntervalMinutes || 60
    );
    const feeds = await fetchFeeds();
    return NextResponse.json({ ok: true, feeds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to add feed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      id?: number;
      enabled?: boolean;
      action?: "fetch";
    };
    if (!body.id) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    if (body.action === "fetch") {
      await fetchFeedNow(body.id);
    } else if (typeof body.enabled === "boolean") {
      await toggleFeed(body.id, body.enabled);
    } else {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    const feeds = await fetchFeeds();
    return NextResponse.json({ ok: true, feeds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update feed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id") || "0");
    if (!id) {
      return NextResponse.json({ error: "Feed ID required" }, { status: 400 });
    }
    const existingFeeds = await fetchFeeds().catch(() => []);
    const targetFeed = existingFeeds.find((f) => f.id === id);
    await deleteFeed(id);
    if (targetFeed?.url) {
      const match = targetFeed.url.match(/\/api\/web-feed\/([^/?#]+)/i);
      if (match?.[1]) {
        deleteWebFeed(decodeURIComponent(match[1]));
      }
    }
    const feeds = await fetchFeeds();
    return NextResponse.json({ ok: true, feeds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete feed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
