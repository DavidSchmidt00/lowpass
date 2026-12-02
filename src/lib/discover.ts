import * as cheerio from "cheerio";
import { getGeminiClient, stripJsonFences } from "./gemini";
import { fetchFeeds, getPreferences } from "./newscope";
import { getSettings } from "./store";
import type {
  DiscoveredFeed,
  FeedItem,
  IngestProposal,
  WebFeedCandidate,
} from "./types";
import { findRssHubCandidates } from "./rsshub";
import { getInternalWebFeedUrl, proposeWebFeed } from "./webfeed";

const USER_AGENT =
  "Mozilla/5.0 (compatible; AI-News-Briefing/1.0; +https://github.com/newscope)";
const PAGE_TIMEOUT_MS = 10_000;
const PROBE_TIMEOUT_MS = 4_000;
const RSSHUB_PROBE_TIMEOUT_MS = 8_000;
const MAX_EXCERPT_CHARS = 5_000;
const MAX_PROFILE_CHARS = 950;

const COMMON_FEED_PATHS = [
  "/blog/rss.xml",
  "/blog/feed.xml",
  "/blog/feed",
  "/blog/atom.xml",
  "/blog/index.xml",
  "/rss.xml",
  "/feed.xml",
  "/feed/",
  "/feed",
  "/atom.xml",
  "/index.xml",
  "/rss",
];

const GITHUB_NON_REPO_SEGMENTS = new Set([
  "topics",
  "explore",
  "orgs",
  "users",
  "settings",
  "search",
  "marketplace",
  "sponsors",
  "notifications",
  "pulls",
  "issues",
  "features",
  "enterprise",
  "pricing",
  "about",
  "login",
  "signup",
]);

export interface PageLinkFeed {
  url: string;
  title: string;
}

export interface PageMetadata {
  finalUrl: string;
  title: string;
  siteName: string;
  excerpt: string;
  linkFeeds: PageLinkFeed[];
  anchorFeeds: PageLinkFeed[];
}

export function validateHttpUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("URL darf nicht leer sein.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Ungültige URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Nur http:// und https:// URLs werden unterstützt.");
  }
  if (!parsed.hostname) {
    throw new Error("Ungültiger Hostname in der URL.");
  }
  return parsed;
}

function normalizeFeedUrl(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
}

function extractLinkFeeds(
  $: cheerio.CheerioAPI,
  baseUrl: string,
  fallbackTitle: string
): PageLinkFeed[] {
  const seen = new Set<string>();
  const feeds: PageLinkFeed[] = [];

  $('link[rel~="alternate"]').each((_, el) => {
    const type = ($(el).attr("type") || "").split(";")[0].trim().toLowerCase();
    if (type !== "application/rss+xml" && type !== "application/atom+xml") {
      return;
    }
    const href = $(el).attr("href")?.trim();
    if (!href) return;
    try {
      const resolved = new URL(href, baseUrl).toString();
      if (!resolved.startsWith("http://") && !resolved.startsWith("https://")) {
        return;
      }
      if (seen.has(resolved)) return;
      seen.add(resolved);
      const title = $(el).attr("title")?.trim() || fallbackTitle;
      feeds.push({ url: resolved, title });
    } catch {
      // Ignore malformed href
    }
  });

  return feeds;
}

function extractAnchorFeeds(
  $: cheerio.CheerioAPI,
  baseUrl: string,
  fallbackTitle: string
): PageLinkFeed[] {
  const seen = new Set<string>();
  const feeds: PageLinkFeed[] = [];
  const feedHrefPattern = /(\.(xml|rss|atom)|\/(rss|feed)\/?)$/i;

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (!href) return;
    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return;
      const pathname = resolved.pathname.toLowerCase();
      if (pathname.includes("sitemap")) return;
      if (!feedHrefPattern.test(pathname)) return;
      const urlStr = resolved.toString();
      if (seen.has(urlStr)) return;
      seen.add(urlStr);
      const label = $(el).text().trim() || fallbackTitle;
      feeds.push({ url: urlStr, title: label });
    } catch {
      // Ignore malformed href
    }
  });

  return feeds.slice(0, 6);
}

export async function fetchPageMetadata(url: string): Promise<PageMetadata> {
  const parsed = validateHttpUrl(url);

  const res = await fetch(parsed.toString(), {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Artikel konnte nicht geladen werden (HTTP ${res.status}).`);
  }

  const finalUrl = res.url || parsed.toString();
  const finalParsed = new URL(finalUrl);
  const html = await res.text();
  const $ = cheerio.load(html);

  const hostname = finalParsed.hostname.replace(/^www\./, "");
  const siteName =
    $('meta[property="og:site_name"]').attr("content")?.trim() ||
    $('meta[name="application-name"]').attr("content")?.trim() ||
    hostname;

  const title =
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $('meta[name="twitter:title"]').attr("content")?.trim() ||
    $("title").first().text().trim() ||
    $("h1").first().text().trim() ||
    hostname;

  const linkFeeds = extractLinkFeeds($, finalUrl, siteName);
  const anchorFeeds = extractAnchorFeeds($, finalUrl, siteName);

  // Strip non-content boilerplate before reading excerpt text
  $("script, style, noscript, svg, nav, footer, header, aside").remove();

  let rawText = $("article").first().text().replace(/\s+/g, " ").trim();
  if (rawText.length < 150) {
    const mainText = $("main").first().text().replace(/\s+/g, " ").trim();
    if (mainText.length > rawText.length) {
      rawText = mainText;
    }
  }
  if (rawText.length < 150) {
    const bodyText = $("body").first().text().replace(/\s+/g, " ").trim();
    if (bodyText.length > rawText.length) {
      rawText = bodyText;
    }
  }

  return {
    finalUrl,
    title,
    siteName,
    excerpt: rawText.slice(0, MAX_EXCERPT_CHARS),
    linkFeeds,
    anchorFeeds,
  };
}

async function readHeadChunk(res: Response, maxBytes = 8192): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;

  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        text += decoder.decode(value, { stream: true });
      }
    }
    text += decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
  }
  return text;
}

function extractXmlFeedTitle(xmlHead: string, fallback: string): string {
  const match = xmlHead.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return fallback;
  const cleaned = match[1]
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

async function probeFeedUrl(
  feedUrl: string,
  fallbackTitle: string,
  options?: { timeoutMs?: number; skipHead?: boolean }
): Promise<{ url: string; title: string } | null> {
  const timeoutMs = options?.timeoutMs ?? PROBE_TIMEOUT_MS;
  try {
    // Quick HEAD check first to skip obvious 404/405/non-feed binaries cheaply when supported
    if (!options?.skipHead) {
      const headRes = await fetch(feedUrl, {
        method: "HEAD",
        headers: { "User-Agent": USER_AGENT },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      }).catch(() => null);

      if (headRes && headRes.status === 404) {
        return null;
      }
    }

    const res = await fetch(feedUrl, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });

    if (!res.ok) return null;

    const head = (await readHeadChunk(res)).trim();
    if (!head) return null;

    const lower = head.toLowerCase();
    if (
      lower.startsWith("<!doctype html") ||
      lower.startsWith("<html") ||
      /<(urlset|sitemapindex)\b/i.test(head)
    ) {
      return null;
    }
    if (!/<(rss|feed|rdf:rdf)\b/i.test(head)) {
      return null;
    }

    return {
      url: res.url || feedUrl,
      title: extractXmlFeedTitle(head, fallbackTitle),
    };
  } catch {
    return null;
  }
}

function getPlatformFeedCandidate(
  parsedUrl: URL,
  fallbackTitle: string
): { url: string; title: string } | null {
  const host = parsedUrl.hostname.toLowerCase();

  if (host === "github.com" || host === "www.github.com") {
    const parts = parsedUrl.pathname.split("/").filter(Boolean);
    if (parts.length >= 2 && !GITHUB_NON_REPO_SEGMENTS.has(parts[0].toLowerCase())) {
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/, "");
      return {
        url: `https://github.com/${owner}/${repo}/releases.atom`,
        title: `${owner}/${repo} Releases`,
      };
    }
  }

  if (host.endsWith(".bearblog.dev")) {
    return {
      url: `${parsedUrl.origin}/feed/`,
      title: fallbackTitle,
    };
  }

  if (host.endsWith(".substack.com")) {
    return {
      url: `${parsedUrl.origin}/feed`,
      title: fallbackTitle,
    };
  }

  return null;
}

export async function discoverRssFeed(
  articleUrl: string,
  existingFeeds: FeedItem[],
  prefetchedMeta?: PageMetadata
): Promise<{ discoveredFeed: DiscoveredFeed | null; alreadySubscribed: boolean }> {
  const parsed = validateHttpUrl(articleUrl);
  const fallbackTitle = parsed.hostname.replace(/^www\./, "");
  const subscribedSet = new Set(
    existingFeeds.map((f) => normalizeFeedUrl(f.url)).filter(Boolean)
  );

  const finalize = (feed: DiscoveredFeed | null) => ({
    discoveredFeed: feed,
    alreadySubscribed: feed ? subscribedSet.has(normalizeFeedUrl(feed.url)) : false,
  });

  // Check GitHub repo platform feed before generic link tags (which often point to commits.atom)
  const host = parsed.hostname.toLowerCase();
  const platformCandidate = getPlatformFeedCandidate(parsed, prefetchedMeta?.siteName || fallbackTitle);
  if (platformCandidate && (host === "github.com" || host === "www.github.com")) {
    const verified = await probeFeedUrl(platformCandidate.url, platformCandidate.title);
    if (verified) {
      return finalize({ url: verified.url, title: verified.title, method: "platform" });
    }
  }

  // 1. Check <link rel="alternate"> from the article page itself
  let meta = prefetchedMeta;
  if (!meta) {
    meta = await fetchPageMetadata(parsed.toString()).catch(() => undefined);
  }
  if (meta && meta.linkFeeds.length > 0) {
    return finalize({
      url: meta.linkFeeds[0].url,
      title: meta.linkFeeds[0].title,
      method: "link-tag",
    });
  }

  // 1b. Verify <a href> links that look like RSS/Atom feeds on the article page
  if (meta && meta.anchorFeeds.length > 0) {
    const verifiedAnchors = await Promise.all(
      meta.anchorFeeds.map((a) => probeFeedUrl(a.url, a.title))
    );
    const match = verifiedAnchors.find((r) => r !== null);
    if (match) {
      return finalize({ url: match.url, title: match.title, method: "link-tag" });
    }
  }

  // 2. Platform-specific feed patterns (Bearblog, Substack)
  if (platformCandidate) {
    const verified = await probeFeedUrl(platformCandidate.url, platformCandidate.title);
    if (verified) {
      return finalize({ url: verified.url, title: verified.title, method: "platform" });
    }
  }

  // 3. Check root origin HTML <link rel="alternate"> and feed-like <a> links if on a sub-path
  if (parsed.pathname !== "/" && parsed.pathname !== "") {
    const rootMeta = await fetchPageMetadata(parsed.origin).catch(() => undefined);
    if (rootMeta && rootMeta.linkFeeds.length > 0) {
      return finalize({
        url: rootMeta.linkFeeds[0].url,
        title: rootMeta.linkFeeds[0].title,
        method: "link-tag",
      });
    }
    if (rootMeta && rootMeta.anchorFeeds.length > 0) {
      const verifiedRootAnchors = await Promise.all(
        rootMeta.anchorFeeds.map((a) => probeFeedUrl(a.url, a.title))
      );
      const match = verifiedRootAnchors.find((r) => r !== null);
      if (match) {
        return finalize({ url: match.url, title: match.title, method: "link-tag" });
      }
    }
  }

  // 4. Probe common well-known RSS/Atom paths in parallel, picking highest-priority match
  const siteTitle = meta?.siteName || fallbackTitle;
  const probeResults = await Promise.all(
    COMMON_FEED_PATHS.map((p) => probeFeedUrl(`${parsed.origin}${p}`, siteTitle))
  );
  const firstMatch = probeResults.find((r) => r !== null);
  if (firstMatch) {
    return finalize({
      url: firstMatch.url,
      title: firstMatch.title,
      method: "well-known",
    });
  }

  // 5. Optional self-hosted RSSHub Radar route discovery (when RSSHUB_URL is configured)
  const rsshubCandidates = await findRssHubCandidates(parsed.toString());
  for (const cand of rsshubCandidates) {
    const verified = await probeFeedUrl(cand.url, cand.title || siteTitle, {
      timeoutMs: RSSHUB_PROBE_TIMEOUT_MS,
      skipHead: true,
    });
    if (verified) {
      return finalize({
        url: verified.url,
        title: verified.title,
        method: "rsshub",
      });
    }
  }

  return finalize(null);
}

function clampProfileLength(text: string, maxLen = MAX_PROFILE_CHARS): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;

  const sliced = cleaned.slice(0, maxLen);
  const sentenceEnd = Math.max(sliced.lastIndexOf(". "), sliced.lastIndexOf("; "));
  if (sentenceEnd >= Math.floor(maxLen * 0.6)) {
    return sliced.slice(0, sentenceEnd + 1).trim();
  }
  const wordEnd = sliced.lastIndexOf(" ");
  if (wordEnd >= Math.floor(maxLen * 0.7)) {
    return sliced.slice(0, wordEnd).trim();
  }
  return sliced.trim();
}

export async function analyzeAndProposeIngest(
  url: string,
  sentiment: "like" | "dislike",
  note?: string
): Promise<IngestProposal> {
  const parsedUrl = validateHttpUrl(url);
  const cleanNote = note?.trim() || undefined;

  const [pageMetaResult, existingFeeds, preferences] = await Promise.all([
    fetchPageMetadata(parsedUrl.toString()).catch((err: unknown) => ({
      error: err instanceof Error ? err : new Error("Artikel konnte nicht geladen werden."),
    })),
    fetchFeeds().catch(() => [] as FeedItem[]),
    getPreferences().catch(() => ({
      summary: "",
      enabled: true,
      feedbackCount: 0,
      lastUpdate: null,
    })),
  ]);

  const fallbackHostname = parsedUrl.hostname.replace(/^www\./, "");
  let pageMeta: PageMetadata;
  let fetchError: Error | null = null;
  if ("error" in pageMetaResult) {
    fetchError = pageMetaResult.error;
    pageMeta = {
      finalUrl: parsedUrl.toString(),
      title: fallbackHostname,
      siteName: fallbackHostname,
      excerpt: "",
      linkFeeds: [],
      anchorFeeds: [],
    };
  } else {
    pageMeta = pageMetaResult;
  }

  const { discoveredFeed, alreadySubscribed: rssAlreadySubscribed } =
    await discoverRssFeed(
      pageMeta.finalUrl || parsedUrl.toString(),
      existingFeeds,
      pageMeta
    );

  if (fetchError && !discoveredFeed) {
    throw fetchError;
  }
  if (fetchError && discoveredFeed) {
    pageMeta.title = discoveredFeed.title || pageMeta.title;
  }

  let webFeedCandidate: WebFeedCandidate | null = null;
  let alreadySubscribed = rssAlreadySubscribed;

  if (!discoveredFeed) {
    webFeedCandidate = await proposeWebFeed(
      pageMeta.finalUrl || parsedUrl.toString(),
      pageMeta.siteName
    ).catch(() => null);

    if (webFeedCandidate) {
      const internalUrl = normalizeFeedUrl(
        getInternalWebFeedUrl(webFeedCandidate.slug)
      );
      const webFeedSlugSuffix = `/api/web-feed/${webFeedCandidate.slug.toLowerCase()}`;
      alreadySubscribed = existingFeeds.some((f) => {
        const norm = normalizeFeedUrl(f.url);
        return norm === internalUrl || norm.endsWith(webFeedSlugSuffix);
      });
    }
  }

  const settings = getSettings();
  const model = settings.briefingModel || "gemini-4-hydrogen";
  const currentProfile = preferences.summary.trim();
  const currentStyle = (settings.briefingStyle || "").trim();

  const prompt = `You are a sharp, zero-fluff taste-profile curator for an experienced senior software engineer's AI/engineering news reader (Newscope) and daily briefing generator.

The reader just submitted an external article URL with sentiment "${sentiment.toUpperCase()}".
${cleanNote ? `Reader note: "${cleanNote}"\n` : ""}
Article metadata:
- Title: ${pageMeta.title}
- Source: ${pageMeta.siteName}
- URL: ${pageMeta.finalUrl}
- Excerpt:
${pageMeta.excerpt || "(No excerpt extracted)"}

Current Newscope preference profile (${currentProfile.length} chars, hard max limit is 1000 chars):
${currentProfile || "(Empty profile so far)"}

Current Briefing style profile (${currentStyle.length} chars, max 600 chars — controls tone, technical depth, and density of daily briefings):
${currentStyle || "(Default senior engineer style)"}

Return ONLY valid JSON matching this exact schema:
{
  "articleEssence": "1 crisp German sentence capturing what makes this article notable (topic + technical depth/style).",
  "shouldUpdateProfile": false,
  "profileChangeReason": "1 short German sentence explaining what broad topic/preference was adjusted, or why the existing profile already covers it.",
  "proposedProfile": "Updated Newscope preference summary (English or German matching existing profile language), STRICTLY <= 950 characters.",
  "shouldUpdateStyle": false,
  "styleChangeReason": "1 short German sentence explaining what briefing style rule (tone, depth, format) was refined, or why the current style already fits.",
  "proposedStyle": "Updated concise German briefing style profile, STRICTLY <= 600 characters."
}

Rules:
- Default to "shouldUpdateProfile": false and "shouldUpdateStyle": false! If the current profile/style already covers the article's domain and tone, keep them unchanged.
- NEVER overfit to a single article: NEVER add narrow single-article buzzwords, specific filenames (such as CLAUDE.md or AGENTS.md), or one-off concepts as permanent core focuses.
- Set "shouldUpdateProfile": true ONLY if the article introduces a genuinely new BROAD topic area or anti-preference missing from the profile, OR if the reader's explicit note specifically asks to prioritize or avoid something.
- Set "shouldUpdateStyle": true ONLY if the article or reader note highlights a clear stylistic preference/anti-preference for how briefings should be written (e.g., depth, benchmarks/code tradeoffs, avoiding hype/marketing fluff).
- "proposedProfile":
  - MUST be <= 950 characters (count carefully; Newscope truncates at 1000).
  - Preserve existing core preferences; do not delete existing topics unless condensing phrasing slightly to fit.
  - Keep additions broad and durable (e.g., category-level interests or avoidances, not article-specific details).
- "proposedStyle":
  - MUST be <= 600 characters, crisp German, focused purely on tone, technical depth, and briefing format.
- No hype, no emojis, stay concrete and technical.`;

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.25,
    },
  });

  const raw = stripJsonFences(response.text || "{}");
  const parsed = JSON.parse(raw) as {
    articleEssence?: string;
    shouldUpdateProfile?: boolean;
    profileChangeReason?: string;
    proposedProfile?: string;
    shouldUpdateStyle?: boolean;
    styleChangeReason?: string;
    proposedStyle?: string;
  };

  const shouldUpdateProfile = Boolean(parsed.shouldUpdateProfile);
  const rawProposed =
    typeof parsed.proposedProfile === "string" && parsed.proposedProfile.trim()
      ? parsed.proposedProfile
      : currentProfile;
  const proposedProfile = clampProfileLength(
    shouldUpdateProfile ? rawProposed : currentProfile || rawProposed
  );

  const shouldUpdateStyle = Boolean(parsed.shouldUpdateStyle);
  const rawProposedStyle =
    typeof parsed.proposedStyle === "string" && parsed.proposedStyle.trim()
      ? parsed.proposedStyle.trim()
      : currentStyle;
  const proposedStyle = (
    shouldUpdateStyle ? rawProposedStyle : currentStyle || rawProposedStyle
  ).slice(0, 600);

  return {
    url: parsedUrl.toString(),
    sentiment,
    articleTitle: pageMeta.title,
    articleSource: pageMeta.siteName,
    articleEssence:
      parsed.articleEssence?.trim() ||
      `${pageMeta.title} (${pageMeta.siteName})`,
    ...(cleanNote ? { note: cleanNote } : {}),
    discoveredFeed,
    webFeedCandidate,
    alreadySubscribed,
    currentProfile,
    proposedProfile,
    profileChangeReason:
      parsed.profileChangeReason?.trim() ||
      (shouldUpdateProfile
        ? "Präferenzprofil anhand des Artikels verfeinert."
        : "Das bestehende Profil deckt diesen Themenbereich bereits ab."),
    shouldUpdateProfile,
    currentStyle,
    proposedStyle,
    styleChangeReason:
      parsed.styleChangeReason?.trim() ||
      (shouldUpdateStyle
        ? "Briefing-Stilprofil anhand des Artikels verfeinert."
        : "Das aktuelle Stilprofil passt bereits."),
    shouldUpdateStyle,
  };
}
