import { fetchArticles } from "./newscope";
import {
  getFeedbackMap,
  getRecentBriefings,
  normalizeArticleUrl,
} from "./store";
import type { Article, DailyBriefing } from "./types";

const MAX_AGE_HOURS = 36;
const PREVIOUS_BRIEFING_GRACE_HOURS = 2;
const MAX_NEWSCOPE_PAGES = 5;
const DEDUP_BRIEFING_LOOKBACK = 14;

function isMidnightTimestamp(iso: string): boolean {
  const trimmed = iso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return true;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getUTCHours() === 0 &&
    parsed.getUTCMinutes() === 0 &&
    parsed.getUTCSeconds() === 0
  );
}

export function filterFreshBriefingArticles(
  articles: Article[],
  opts: {
    todayDateStr: string;
    previousBriefings: DailyBriefing[];
    feedbackMap?: Record<number, "like" | "dislike">;
    nowMs?: number;
    maxAgeHours?: number;
  }
): Article[] {
  const nowMs = opts.nowMs ?? Date.now();
  const maxAgeHours = opts.maxAgeHours ?? MAX_AGE_HOURS;
  const windowCutoffMs = nowMs - maxAgeHours * 3_600_000;

  const seenIds = new Set<number>();
  const seenLinks = new Set<string>();

  for (const b of opts.previousBriefings) {
    if (b.date === opts.todayDateStr) continue;
    for (const s of b.signals) {
      seenIds.add(s.articleId);
      if (s.link) seenLinks.add(normalizeArticleUrl(s.link));
      if (Array.isArray(s.sources)) {
        for (const src of s.sources) {
          seenIds.add(src.articleId);
          if (src.link) seenLinks.add(normalizeArticleUrl(src.link));
        }
      }
    }
    for (const dd of b.deepDives) {
      seenIds.add(dd.articleId);
      if (dd.link) seenLinks.add(normalizeArticleUrl(dd.link));
      if (Array.isArray(dd.sources)) {
        for (const src of dd.sources) {
          seenIds.add(src.articleId);
          if (src.link) seenLinks.add(normalizeArticleUrl(src.link));
        }
      }
    }
  }

  // Use the latest briefing strictly before today as an additional recency anchor
  // (with a short grace period for RSS polling delay) so older unpicked articles
  // from before yesterday's briefing don't bleed into today's briefing.
  const latestPrev = opts.previousBriefings
    .filter((b) => b.date < opts.todayDateStr)
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  const prevGeneratedMs = latestPrev ? Date.parse(latestPrev.generatedAt) : Number.NaN;
  const prevCutoffMs =
    !Number.isNaN(prevGeneratedMs) && prevGeneratedMs <= nowMs
      ? prevGeneratedMs - PREVIOUS_BRIEFING_GRACE_HOURS * 3_600_000
      : Number.NaN;
  const effectiveTimestampCutoffMs = !Number.isNaN(prevCutoffMs)
    ? Math.max(windowCutoffMs, prevCutoffMs)
    : windowCutoffMs;

  const dedupedById = new Map<number, Article>();

  for (const art of articles) {
    if (dedupedById.has(art.id)) continue;

    // Exclude explicitly disliked articles
    const vote = art.feedback ?? opts.feedbackMap?.[art.id] ?? null;
    if (vote === "dislike") continue;

    // Exclude articles already covered in previous briefings
    if (seenIds.has(art.id)) continue;
    if (art.link && seenLinks.has(normalizeArticleUrl(art.link))) continue;

    // Enforce recency window when published timestamp is available
    if (art.published) {
      const pubMs = Date.parse(art.published);
      if (!Number.isNaN(pubMs)) {
        const cutoff = isMidnightTimestamp(art.published)
          ? windowCutoffMs
          : effectiveTimestampCutoffMs;
        if (pubMs < cutoff) continue;
      }
    }

    dedupedById.set(art.id, art);
  }

  return Array.from(dedupedById.values());
}

export async function fetchFreshBriefingArticles(
  minScore: number,
  todayDateStr: string
): Promise<Article[]> {
  const nowMs = Date.now();
  const windowCutoffMs = nowMs - MAX_AGE_HOURS * 3_600_000;
  const collected: Article[] = [];

  for (let page = 1; page <= MAX_NEWSCOPE_PAGES; page++) {
    const res = await fetchArticles({
      minScore,
      sort: "published",
      page,
    });

    if (res.articles.length === 0) break;
    collected.push(...res.articles);

    // Since results are sorted newest-first, stop paginating once all dated
    // articles on this page are already older than the maximum recency window.
    const datedTimestamps = res.articles
      .map((a) => (a.published ? Date.parse(a.published) : Number.NaN))
      .filter((ms) => !Number.isNaN(ms));

    const allOlderThanWindow =
      datedTimestamps.length > 0 &&
      datedTimestamps.every((ms) => ms < windowCutoffMs);

    if (!res.hasMore || allOlderThanWindow) break;
  }

  const previousBriefings = getRecentBriefings(todayDateStr, DEDUP_BRIEFING_LOOKBACK);
  const feedbackMap = getFeedbackMap();

  return filterFreshBriefingArticles(collected, {
    todayDateStr,
    previousBriefings,
    feedbackMap,
    nowMs,
  });
}
