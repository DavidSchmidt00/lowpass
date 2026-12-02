import * as cheerio from "cheerio";
import { clampUtf8Bytes } from "./profile";
import type { Article, FeedItem, PreferenceProfile } from "./types";

const NEWSCOPE_URL = (
  process.env.NEWSCOPE_URL || "http://newscope.railway.internal:8080"
).replace(/\/+$/, "");

async function nsFetch(path: string, init?: RequestInit): Promise<Response> {
  const url = `${NEWSCOPE_URL}${path}`;
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Newscope ${init?.method || "GET"} ${path} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return res;
}

export async function fetchArticles(opts?: {
  minScore?: number;
  topic?: string;
  feed?: string;
  sort?: "score" | "date" | "published" | "source";
  page?: number;
  search?: string;
  liked?: boolean;
}): Promise<{
  articles: Article[];
  topics: string[];
  feeds: string[];
  hasMore: boolean;
  totalCount: number;
  page: number;
}> {
  const params = new URLSearchParams();
  if (opts?.minScore !== undefined) params.set("score", String(opts.minScore));
  if (opts?.topic) params.set("topic", opts.topic);
  if (opts?.feed) params.set("feed", opts.feed);
  if (opts?.sort) {
    params.set("sort", opts.sort === "date" ? "published" : opts.sort);
  }
  const currentPage = opts?.page && opts.page > 1 ? opts.page : 1;
  if (currentPage > 1) params.set("page", String(currentPage));
  if (opts?.liked) params.set("liked", "true");

  const endpoint = opts?.search
    ? `/search?q=${encodeURIComponent(opts.search)}&${params.toString()}`
    : `/articles?${params.toString()}`;

  const res = await nsFetch(endpoint);
  const html = await res.text();
  const $ = cheerio.load(html);

  const articles: Article[] = [];
  const topicSet = new Set<string>();
  const feedSet = new Set<string>();

  $("article.article-card").each((_, el) => {
    const $el = $(el);

    const likePost = $el.find('button[hx-post*="/api/v1/feedback/"]').first().attr("hx-post") || "";
    const idMatch = likePost.match(/\/api\/v1\/feedback\/(\d+)\//);
    if (!idMatch) return;
    const id = Number(idMatch[1]);

    const score = Number($el.attr("data-score") || "0");
    const $titleLink = $el.find(".article-header h3 a").first();
    const title = $titleLink.text().trim();
    const link = $titleLink.attr("href") || "";
    const feedName = $el.find(".article-header .feed-name").first().text().trim();
    if (feedName) feedSet.add(feedName);
    const published = $el.find(".article-header time").first().attr("datetime") || "";
    const summary =
      $el.find(".article-summary").first().text().trim() ||
      $el.find(".article-description").first().text().trim();
    const explanation = $el.find(".explanation").first().text().trim();

    const topics: string[] = [];
    $el.find(".topics .topic-tag").each((__, tagEl) => {
      const t = $(tagEl).text().trim();
      if (t) {
        topics.push(t);
        topicSet.add(t);
      }
    });

    let feedback: "like" | "dislike" | null = null;
    if ($el.find(".btn-like.active, .btn-like-small.active").length > 0) {
      feedback = "like";
    } else if ($el.find(".btn-dislike.active, .btn-dislike-small.active").length > 0) {
      feedback = "dislike";
    }

    const hasContent = $el.find(`#content-toggle-${id}`).length > 0;

    if (title) {
      articles.push({
        id,
        title,
        link,
        feedName,
        published,
        score,
        summary,
        explanation,
        topics,
        feedback,
        hasContent,
      });
    }
  });

  // Also gather topics & feeds from filter dropdowns if present
  $("#topic-filter option").each((_, opt) => {
    const val = $(opt).attr("value")?.trim();
    if (val) topicSet.add(val);
  });

  $("#feed-filter option").each((_, opt) => {
    const val = $(opt).attr("value")?.trim();
    if (val) feedSet.add(val);
  });

  // Parse pagination metadata from Newscope's #pagination block
  const hasMore = $('#pagination a[title="Next page"]').length > 0;
  const paginationText = $("#pagination .pagination-info").text();
  const totalMatch = paginationText.match(/of\s+(\d+)\s+articles/i);
  const totalCount = totalMatch ? Number(totalMatch[1]) : articles.length;

  return {
    articles,
    topics: Array.from(topicSet).sort((a, b) => a.localeCompare(b)),
    feeds: Array.from(feedSet).sort((a, b) => a.localeCompare(b)),
    hasMore,
    totalCount,
    page: currentPage,
  };
}

export async function sendFeedback(
  articleId: number,
  action: "like" | "dislike"
): Promise<void> {
  await nsFetch(`/api/v1/feedback/${articleId}/${action}`, { method: "POST" });
}

export async function collectNewscopeFeedback(): Promise<Record<number, "like" | "dislike">> {
  const results = await Promise.allSettled([
    fetchArticles({ minScore: 0, sort: "date", page: 1 }),
    fetchArticles({ minScore: 0, sort: "score", page: 1 }),
    fetchArticles({ minScore: 0, liked: true, page: 1 }),
  ]);

  const votes: Record<number, "like" | "dislike"> = {};
  for (const res of results) {
    if (res.status !== "fulfilled") continue;
    for (const art of res.value.articles) {
      if (art.feedback) {
        votes[art.id] = art.feedback;
      }
    }
  }
  return votes;
}

export async function extractAndGetContent(articleId: number): Promise<string> {
  // Try getting already-extracted content first
  try {
    const res = await nsFetch(`/api/v1/articles/${articleId}/content`);
    const html = await res.text();
    const text = cheerio.load(html).text().replace(/\s+/g, " ").trim();
    if (text.length > 200) return text;
  } catch {
    // Not extracted yet
  }

  // Trigger extraction
  try {
    await nsFetch(`/api/v1/extract/${articleId}`, { method: "POST" });
    const res = await nsFetch(`/api/v1/articles/${articleId}/content`);
    const html = await res.text();
    return cheerio.load(html).text().replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

export async function getPreferences(): Promise<PreferenceProfile> {
  const res = await nsFetch("/api/v1/preferences");
  const data = (await res.json()) as {
    summary?: string;
    enabled?: boolean;
    feedback_count?: number;
    last_update?: string | null;
  };
  return {
    summary: data.summary || "",
    enabled: data.enabled !== false,
    feedbackCount: data.feedback_count || 0,
    lastUpdate: data.last_update || null,
  };
}

export async function updatePreferences(
  summary: string,
  enabled = true
): Promise<void> {
  await nsFetch("/api/v1/preferences", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ summary: clampUtf8Bytes(summary, 1000), enabled }),
  });
}

export async function fetchFeeds(): Promise<FeedItem[]> {
  const res = await nsFetch("/feeds");
  const html = await res.text();
  const $ = cheerio.load(html);
  const feeds: FeedItem[] = [];

  $(".feed-card, [data-feed-id]").each((_, el) => {
    const $el = $(el);
    const delAttr = $el.find('[hx-delete*="/api/v1/feeds/"]').first().attr("hx-delete") || "";
    const idMatch = delAttr.match(/\/api\/v1\/feeds\/(\d+)/);
    const idAttrMatch = ($el.attr("id") || "").match(/^feed-(\d+)$/);
    const id = idMatch
      ? Number(idMatch[1])
      : idAttrMatch
        ? Number(idAttrMatch[1])
        : Number($el.attr("data-feed-id") || "0");
    if (!id) return;

    const title =
      $el.find("h3, .feed-title").first().text().trim() ||
      $el.find('input[name="title"]').first().attr("value") ||
      `Feed #${id}`;
    const url =
      $el.find("a.feed-url, .feed-url").first().text().trim() ||
      $el.find('a[href^="http"]').first().attr("href") ||
      "";
    const isDisabled =
      $el.hasClass("disabled") ||
      $el.find(".status-badge.status-disabled").length > 0 ||
      $el.find('[hx-post*="/enable"]').length > 0;

    const errorBadgeText = $el.find(".status-badge.status-error").first().text().trim();
    const errorCountMatch = errorBadgeText.match(/(\d+)/);
    const errorCount = errorCountMatch ? Number(errorCountMatch[1]) : 0;

    const rawError = $el
      .find(".feed-error")
      .first()
      .text()
      .replace(/^last\s+error\s*:\s*/i, "")
      .replace(/\s+/g, " ")
      .trim();
    const lastError = rawError || undefined;

    let fetchIntervalMinutes = 60;
    let lastFetched: string | undefined;
    let nextFetch: string | undefined;

    $el.find(".feed-meta span").each((__, metaEl) => {
      const $meta = $(metaEl);
      const text = $meta.text().trim();
      const intervalMatch = text.match(/update\s+interval\s*:\s*(\d+)\s*minutes?/i);
      if (intervalMatch) {
        fetchIntervalMinutes = Number(intervalMatch[1]) || 60;
      } else if (/^last\s+fetched\s*:/i.test(text)) {
        lastFetched = $meta.find("time").first().attr("datetime") || undefined;
      } else if (/^next\s+fetch\s*:/i.test(text)) {
        nextFetch = $meta.find("time").first().attr("datetime") || undefined;
      }
    });

    feeds.push({
      id,
      title,
      url,
      enabled: !isDisabled,
      fetchIntervalMinutes,
      ...(lastFetched ? { lastFetched } : {}),
      ...(nextFetch ? { nextFetch } : {}),
      errorCount: errorCount || (lastError ? 1 : 0),
      ...(lastError ? { lastError } : {}),
    });
  });

  return feeds;
}

export async function createFeed(
  title: string,
  url: string,
  fetchIntervalMinutes = 60
): Promise<void> {
  const body = new URLSearchParams({
    title,
    url,
    fetch_interval: String(fetchIntervalMinutes),
  });
  await nsFetch("/api/v1/feeds", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
}

export async function deleteFeed(id: number): Promise<void> {
  await nsFetch(`/api/v1/feeds/${id}`, { method: "DELETE" });
}

export async function toggleFeed(id: number, enable: boolean): Promise<void> {
  await nsFetch(`/api/v1/feeds/${id}/${enable ? "enable" : "disable"}`, {
    method: "POST",
  });
}

export async function fetchFeedNow(id: number): Promise<void> {
  await nsFetch(`/api/v1/feeds/${id}/fetch`, {
    method: "POST",
  });
}
