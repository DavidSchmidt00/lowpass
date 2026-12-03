import type { GoogleGenAI } from "@google/genai";
import { normalizeArticleUrl } from "./store";
import type { Article, SignalSource } from "./types";

export interface StoryClusterSource {
  article: Article;
  angle?: string;
}

export interface StoryCluster {
  clusterId: string;
  topic: string;
  focus?: string;
  isMultiTopicSplit: boolean;
  primaryArticle: Article;
  sources: StoryClusterSource[];
  score: number;
  distinctSourceCount: number;
}

export interface RawClusterMember {
  articleId: number;
  angle?: string;
}

export interface RawStoryCluster {
  topic?: string;
  focus?: string;
  isMultiTopicSplit?: boolean;
  primaryArticleId?: number;
  members?: RawClusterMember[];
}

function stripJsonFencesLocal(text: string): string {
  return text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export function buildFallbackClusters(articles: Article[]): StoryCluster[] {
  return articles.map((article, idx) => ({
    clusterId: `c${idx + 1}`,
    topic: article.title,
    isMultiTopicSplit: false,
    primaryArticle: article,
    sources: [{ article }],
    score: article.score,
    distinctSourceCount: 1,
  }));
}

export function toSignalSources(cluster: StoryCluster): SignalSource[] {
  return cluster.sources.map(({ article, angle }) => ({
    articleId: article.id,
    title: article.title,
    link: article.link,
    source: article.feedName,
    score: article.score,
    ...(angle ? { angle } : {}),
  }));
}

function sanitizeAngle(raw?: string): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return undefined;
  return cleaned.slice(0, 32);
}

/**
 * Validates and hydrates raw LLM cluster output strictly against real candidate articles.
 * Guarantees no invented articleIds or URLs, deduplicates URLs inside each cluster,
 * places the primary source first, and ranks clusters by score + multi-source corroboration.
 */
export function materializeStoryClusters(
  rawClusters: RawStoryCluster[],
  articleMap: Map<number, Article>
): StoryCluster[] {
  const clusters: StoryCluster[] = [];

  for (const raw of rawClusters) {
    const memberEntries = Array.isArray(raw.members) ? raw.members : [];
    const seenArticleIds = new Set<number>();
    const seenUrls = new Set<string>();
    const resolvedSources: StoryClusterSource[] = [];

    const addMember = (articleId: number, angle?: string) => {
      if (seenArticleIds.has(articleId)) return;
      const article = articleMap.get(articleId);
      if (!article) return;

      const normUrl = article.link ? normalizeArticleUrl(article.link) : "";
      if (normUrl && seenUrls.has(normUrl)) return;

      seenArticleIds.add(articleId);
      if (normUrl) seenUrls.add(normUrl);
      resolvedSources.push({
        article,
        angle: sanitizeAngle(angle),
      });
    };

    // Place primaryArticleId first if valid
    if (typeof raw.primaryArticleId === "number") {
      const primaryMember = memberEntries.find((m) => m.articleId === raw.primaryArticleId);
      addMember(raw.primaryArticleId, primaryMember?.angle);
    }

    for (const m of memberEntries) {
      if (typeof m?.articleId === "number") {
        addMember(m.articleId, m.angle);
      }
    }

    if (resolvedSources.length === 0) continue;

    // Sort secondary sources by score desc while keeping primary first
    const [primary, ...secondary] = resolvedSources;
    secondary.sort((a, b) => b.article.score - a.article.score);
    const orderedSources = [primary, ...secondary];

    const maxScore = orderedSources.reduce(
      (max, s) => (s.article.score > max ? s.article.score : max),
      0
    );

    const distinctFeeds = new Set(
      orderedSources.map((s) => s.article.feedName.trim().toLowerCase()).filter(Boolean)
    );
    const distinctSourceCount = Math.max(orderedSources.length, distinctFeeds.size);

    const topic =
      typeof raw.topic === "string" && raw.topic.trim()
        ? raw.topic.trim()
        : primary.article.title;
    const focus =
      typeof raw.focus === "string" && raw.focus.trim() ? raw.focus.trim() : undefined;

    clusters.push({
      clusterId: `c${clusters.length + 1}`,
      topic,
      ...(focus ? { focus } : {}),
      isMultiTopicSplit: Boolean(raw.isMultiTopicSplit),
      primaryArticle: primary.article,
      sources: orderedSources,
      score: Number(maxScore.toFixed(1)),
      distinctSourceCount,
    });
  }

  // Sort by score + modest corroboration boost for multi-source stories
  clusters.sort((a, b) => {
    const boostA = Math.min(a.distinctSourceCount - 1, 3) * 0.25;
    const boostB = Math.min(b.distinctSourceCount - 1, 3) * 0.25;
    const rankDiff = b.score + boostB - (a.score + boostA);
    if (Math.abs(rankDiff) > 0.001) return rankDiff;
    return b.distinctSourceCount - a.distinctSourceCount;
  });

  // Re-index clusterIds cleanly after sorting
  return clusters.map((c, idx) => ({
    ...c,
    clusterId: `c${idx + 1}`,
  }));
}

export async function clusterArticlesForBriefing(
  ai: GoogleGenAI,
  articles: Article[],
  opts: {
    preferenceSummary: string;
    language: "de" | "en";
    model: string;
  }
): Promise<StoryCluster[]> {
  if (articles.length === 0) return [];

  const candidates = [...articles]
    .sort((a, b) => b.score - a.score)
    .slice(0, 40);

  const articleMap = new Map(candidates.map((a) => [a.id, a]));
  const langLabel = opts.language === "en" ? "English" : "German";
  const angleExamples =
    opts.language === "en"
      ? '"Official", "Analysis", "Discussion", "Digest"'
      : '"Originalquelle", "Analyse", "Diskussion", "Überblick"';

  const compactInput = candidates.map((a) => ({
    articleId: a.id,
    title: a.title,
    source: a.feedName,
    score: a.score,
    topics: a.topics.slice(0, 5),
    summary: (a.summary || "").slice(0, 420),
  }));

  const prompt = `You are a precision news-clustering engine preparing candidate stories for a daily senior AI engineering briefing in ${langLabel}.

Reader profile:
${opts.preferenceSummary || "Experienced software engineer focused on LLMs, AI coding tools, agent harnesses, MCP, and AI-assisted SDLC workflows. Avoids beginner tutorials and hype."}

Candidate articles (JSON):
${JSON.stringify(compactInput, null, 2)}

Your task has TWO equally important goals:
1. CROSS-SOURCE STORY CLUSTERING (Many-to-One):
   - Group articles covering the SAME specific event, release, model launch, paper, incident, or announcement into ONE single cluster.
   - Example: An official release blog post + an engineering breakdown + a Hacker News discussion + a newsletter mention of the same release MUST be merged into one cluster.
   - Choose the best primaryArticleId: prefer the official announcement, primary source, or deepest original engineering post over aggregators, social discussions, or roundups.
   - Assign each member a short 1-2 word "angle" label in ${langLabel} (e.g. ${angleExamples}).

2. MULTI-TOPIC ROUNDUP / DIGEST SPLITTING (One-to-Many):
   - Watch for newsletter digests / daily roundups (e.g. "AI News", "Latent Space", "TLDR", "Weekly Roundup") whose title or summary bundles 2+ UNRELATED topics/events in a single article (for example: a security warning AND unrelated model releases AND coding-agent metrics).
   - NEVER leave unrelated topics lumped together in one cluster!
   - Instead, split each genuinely high-signal distinct topic from that roundup into its OWN atomic cluster with:
     - "isMultiTopicSplit": true
     - a focused single-topic "topic" title in ${langLabel}
     - a concise "focus" sentence in ${langLabel} specifying ONLY the single sub-topic to cover from that roundup (and to ignore unrelated items in the same article).
   - If another standalone article in the input covers one of those split topics, MERGE the standalone article and the roundup article into the same cluster (using the standalone article as primaryArticleId!).

Return ONLY valid JSON matching this exact schema:
{
  "clusters": [
    {
      "topic": "Clear, focused single-topic title in ${langLabel}",
      "focus": "Optional: only needed when a member is a multi-topic roundup, specifying which single topic to extract.",
      "isMultiTopicSplit": false,
      "primaryArticleId": 123,
      "members": [
        { "articleId": 123, "angle": "Originalquelle" },
        { "articleId": 456, "angle": "Analyse" }
      ]
    }
  ]
}

Rules:
- Every cluster MUST represent ONE coherent topic or event — never a grab-bag of unrelated stories.
- Only use articleIds that exist verbatim in the input. Never invent IDs.
- Keep at most 18 highest-signal clusters. Drop pure low-signal filler items from roundups.
- Single-topic standalone articles that don't overlap with any other article simply become a 1-member cluster (angle can be omitted for single-member clusters).`;

  try {
    const response = await ai.models.generateContent({
      model: opts.model,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.15,
      },
    });

    const raw = stripJsonFencesLocal(response.text || "{}");
    const parsed = JSON.parse(raw) as { clusters?: RawStoryCluster[] };
    const materialized = materializeStoryClusters(
      Array.isArray(parsed.clusters) ? parsed.clusters : [],
      articleMap
    );

    if (materialized.length > 0) {
      return materialized;
    }
  } catch (err) {
    console.warn("[clustering] Falling back to unclustered articles:", err);
  }

  return buildFallbackClusters(candidates.slice(0, 24));
}
