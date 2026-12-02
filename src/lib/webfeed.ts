import * as cheerio from "cheerio";
import type { WebFeedCandidate, WebFeedConfig } from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 10_000;

const BLOG_INDEX_SEGMENTS = [
  "/blog",
  "/posts",
  "/writing",
  "/articles",
  "/engineering",
];

const SKIP_PATH_SUBSTRINGS = [
  "/tag/",
  "/tags/",
  "/category/",
  "/categories/",
  "/author/",
  "/authors/",
  "/page/",
  "/privacy",
  "/terms",
  "/pricing",
  "/about",
  "/contact",
  "/login",
  "/signup",
];

const GENERIC_CTA_LABELS = new Set([
  "read more",
  "learn more",
  "view more",
  "see more",
  "continue reading",
  "read article",
  "read post",
  "more",
  "blog",
  "home",
  "all posts",
  "back to blog",
]);

export interface ExtractedBlogPost {
  title: string;
  link: string;
  description: string;
  pubDate?: string;
}

export function makeWebFeedSlug(blogUrl: string): string {
  const parsed = new URL(blogUrl);
  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);
  const pathPart =
    segments.length === 0
      ? "index"
      : segments.length === 1
        ? segments[0]
        : segments.join("-");
  const raw = `${host}-${pathPart}`;
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/, "");
}

export function getInternalWebFeedUrl(slug: string): string {
  const base = (
    process.env.INTERNAL_SELF_URL || "http://briefing-dashboard.railway.internal:3000"
  ).replace(/\/+$/, "");
  return `${base}/api/web-feed/${encodeURIComponent(slug)}`;
}

function parseOptionalDate(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return undefined;
  return new Date(parsed).toUTCString();
}

export async function extractBlogPosts(
  blogUrl: string,
  linkPrefix?: string
): Promise<ExtractedBlogPost[]> {
  const parsedBlog = new URL(blogUrl);
  const res = await fetch(parsedBlog.toString(), {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!res.ok) {
    return [];
  }

  const finalBlogUrl = res.url || parsedBlog.toString();
  const baseParsed = new URL(finalBlogUrl);
  const html = await res.text();
  const $ = cheerio.load(html);

  // Strip non-content elements while preserving article/card headers
  $("script, style, noscript, svg, nav, footer").remove();

  const normalizedPrefix = linkPrefix
    ? linkPrefix.startsWith("/")
      ? linkPrefix
      : `/${linkPrefix}`
    : undefined;
  let prefixNoSlash = normalizedPrefix?.replace(/\/+$/, "");

  // If the blog URL redirected to a localized/deeper path ending with the same
  // prefix (e.g. /blog -> /us/en/blog), align the prefix with the final path.
  const requestedPath = parsedBlog.pathname.replace(/\/+$/, "") || "/";
  const finalPath = baseParsed.pathname.replace(/\/+$/, "") || "/";
  if (
    prefixNoSlash &&
    prefixNoSlash === requestedPath &&
    finalPath !== requestedPath &&
    finalPath.endsWith(prefixNoSlash)
  ) {
    prefixNoSlash = finalPath;
  }

  const seenUrls = new Set<string>();
  const posts: ExtractedBlogPost[] = [];
  const $scope = $("main").length > 0 ? $("main").first() : $("body");

  $scope.find("a[href]").each((_, el) => {
    if (posts.length >= 25) return;

    const $a = $(el);
    const rawHref = $a.attr("href")?.trim();
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:")) {
      return;
    }

    let resolved: URL;
    try {
      resolved = new URL(rawHref, finalBlogUrl);
    } catch {
      return;
    }

    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return;
    if (resolved.hostname.replace(/^www\./, "") !== baseParsed.hostname.replace(/^www\./, "")) {
      return;
    }

    const pathname = resolved.pathname.replace(/\/+$/, "") || "/";
    if (pathname === "/" || pathname === baseParsed.pathname.replace(/\/+$/, "")) {
      return;
    }

    const lowerPath = pathname.toLowerCase();
    if (SKIP_PATH_SUBSTRINGS.some((s) => lowerPath.includes(s))) {
      return;
    }

    if (normalizedPrefix && prefixNoSlash) {
      if (
        pathname === prefixNoSlash ||
        !pathname.startsWith(`${prefixNoSlash}/`)
      ) {
        return;
      }
    }

    resolved.hash = "";
    const canonicalUrl = resolved.toString();
    if (seenUrls.has(canonicalUrl)) return;

    const $container = $a.closest("article, li, section, div");
    const headingText =
      $a.find("h1, h2, h3, h4").first().text().replace(/\s+/g, " ").trim() ||
      $a.text().replace(/\s+/g, " ").trim();

    let title = headingText;
    if (title.length < 12 || GENERIC_CTA_LABELS.has(title.toLowerCase())) {
      const cardHeading = $container
        .find("h1, h2, h3, h4")
        .first()
        .text()
        .replace(/\s+/g, " ")
        .trim();
      if (cardHeading.length >= 12) {
        title = cardHeading;
      }
    }

    if (title.length < 12 || GENERIC_CTA_LABELS.has(title.toLowerCase())) {
      return;
    }

    // Trim long concatenated card strings if an <a> wraps title + summary + date
    if (title.length > 160) {
      const innerHeading = $a.find("h1, h2, h3, h4").first().text().replace(/\s+/g, " ").trim();
      if (innerHeading.length >= 12) {
        title = innerHeading;
      } else {
        title = `${title.slice(0, 157)}…`;
      }
    }

    const description = $container
      .find("p")
      .toArray()
      .map((p) => $(p).text().replace(/\s+/g, " ").trim())
      .find((txt) => txt.length >= 20 && txt !== title) || "";

    const timeEl = $container.find("time").first();
    const rawDate =
      timeEl.attr("datetime") ||
      timeEl.text() ||
      $container
        .text()
        .match(/\b(?:20\d{2}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})\b/i)?.[0] ||
      "";
    const pubDate = parseOptionalDate(rawDate);

    seenUrls.add(canonicalUrl);
    posts.push({
      title,
      link: canonicalUrl,
      description: description.slice(0, 500),
      ...(pubDate ? { pubDate } : {}),
    });
  });

  return posts;
}

export async function proposeWebFeed(
  articleUrl: string,
  siteName: string
): Promise<WebFeedCandidate | null> {
  const parsed = new URL(articleUrl);
  const pathSegments = parsed.pathname.split("/").filter(Boolean);

  const candidates: Array<{ blogUrl: string; linkPrefix?: string }> = [];
  const seenBlogUrls = new Set<string>();

  const pushCandidate = (blogUrl: string, linkPrefix?: string) => {
    const clean = blogUrl.replace(/\/+$/, "") || parsed.origin;
    if (seenBlogUrls.has(clean)) return;
    seenBlogUrls.add(clean);
    candidates.push({ blogUrl: clean, linkPrefix });
  };

  const blogSegmentIdx = pathSegments.findIndex((seg) =>
    BLOG_INDEX_SEGMENTS.includes(`/${seg.toLowerCase()}`)
  );

  if (blogSegmentIdx === 0) {
    const first = `/${pathSegments[0].toLowerCase()}`;
    pushCandidate(`${parsed.origin}${first}`, `${first}/`);
  } else if (blogSegmentIdx > 0) {
    const blogRootPath = `/${pathSegments.slice(0, blogSegmentIdx + 1).join("/")}`;
    const childSegment = pathSegments[blogSegmentIdx + 1]?.toLowerCase();
    const isLikelyCategoryIndex =
      pathSegments.length >= blogSegmentIdx + 3 ||
      (childSegment !== undefined &&
        BLOG_INDEX_SEGMENTS.includes(`/${childSegment}`));
    if (isLikelyCategoryIndex) {
      pushCandidate(`${parsed.origin}${parsed.pathname}`, `${blogRootPath}/`);
    }
    pushCandidate(`${parsed.origin}${blogRootPath}`, `${blogRootPath}/`);
  }

  for (const seg of BLOG_INDEX_SEGMENTS) {
    pushCandidate(`${parsed.origin}${seg}`, `${seg}/`);
  }

  pushCandidate(`${parsed.origin}${parsed.pathname}`);

  for (const cand of candidates) {
    try {
      const posts = await extractBlogPosts(cand.blogUrl, cand.linkPrefix);
      if (posts.length >= 2) {
        const slug = makeWebFeedSlug(cand.blogUrl);
        return {
          slug,
          title: siteName || parsed.hostname.replace(/^www\./, ""),
          blogUrl: cand.blogUrl,
          ...(cand.linkPrefix ? { linkPrefix: cand.linkPrefix } : {}),
          sampleCount: posts.length,
          sampleTitles: posts.slice(0, 3).map((p) => p.title),
        };
      }
    } catch {
      // Try next candidate
    }
  }

  return null;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildRssXml(cfg: WebFeedConfig, posts: ExtractedBlogPost[]): string {
  const now = new Date().toUTCString();
  const itemsXml = posts
    .map((post) => {
      const pubTag = post.pubDate
        ? `\n      <pubDate>${escapeXml(post.pubDate)}</pubDate>`
        : "";
      const descTag = post.description
        ? `\n      <description>${escapeXml(post.description)}</description>`
        : "";
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(post.link)}</link>
      <guid isPermaLink="true">${escapeXml(post.link)}</guid>${pubTag}${descTag}
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(cfg.title)}</title>
    <link>${escapeXml(cfg.blogUrl)}</link>
    <description>Virtual Blog-Watcher RSS feed for ${escapeXml(cfg.blogUrl)}</description>
    <lastBuildDate>${escapeXml(now)}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;
}
