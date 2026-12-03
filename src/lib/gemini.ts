import { GoogleGenAI } from "@google/genai";
import {
  clusterArticlesForBriefing,
  toSignalSources,
  type StoryCluster,
} from "./clustering";
import type { Article, BriefingSignal, DailyBriefing, DeepDive, SignalSource } from "./types";
import { extractAndGetContent } from "./newscope";
import {
  clampUtf8Bytes,
  parsePreferenceProfile,
  serializePreferenceProfile,
  utf8ByteLength,
} from "./profile";
import { getSettings } from "./store";

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.LLM_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY (or LLM_API_KEY) environment variable.");
  }
  return new GoogleGenAI({ apiKey });
}

export function stripJsonFences(text: string): string {
  return text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

const VALID_CATEGORIES = new Set<BriefingSignal["category"]>([
  "Models & APIs",
  "AI Coding & Tools",
  "SDLC & Workflows",
  "Engineering",
]);

function normalizeCategory(raw?: string): BriefingSignal["category"] {
  if (raw && VALID_CATEGORIES.has(raw as BriefingSignal["category"])) {
    return raw as BriefingSignal["category"];
  }
  return "Engineering";
}

function selectArticleIdsForExtraction(clusters: StoryCluster[]): number[] {
  // Prefer dedicated standalone clusters for deep dives, then top overall clusters
  const prioritized = [
    ...clusters.filter((c) => !c.isMultiTopicSplit),
    ...clusters.filter((c) => c.isMultiTopicSplit),
  ].slice(0, 3);

  const ids: number[] = [];
  const seen = new Set<number>();

  for (const cluster of prioritized) {
    if (!seen.has(cluster.primaryArticle.id)) {
      seen.add(cluster.primaryArticle.id);
      ids.push(cluster.primaryArticle.id);
    }
    // For multi-source clusters, also extract up to 1 complementary source (max 4 total)
    if (ids.length < 4 && cluster.sources.length > 1) {
      const secondary = cluster.sources[1].article;
      if (!seen.has(secondary.id)) {
        seen.add(secondary.id);
        ids.push(secondary.id);
      }
    }
    if (ids.length >= 4) break;
  }

  return ids;
}

export async function generateDailyBriefing(
  articles: Article[],
  preferenceSummary: string,
  dateStr: string
): Promise<DailyBriefing> {
  const settings = getSettings();
  const model = settings.briefingModel || "gemini-4-hydrogen";
  const langLabel = settings.language === "en" ? "English" : "German";

  if (articles.length === 0) {
    return {
      date: dateStr,
      generatedAt: new Date().toISOString(),
      model,
      lead:
        settings.language === "en"
          ? "No scored articles available yet."
          : "Noch keine bewerteten Artikel für heute vorhanden.",
      signals: [],
      deepDives: [],
    };
  }

  const ai = getGeminiClient();

  // Stage 1: Semantic Cross-Source Story Clustering + Multi-Topic Roundup Decomposition
  const clusters = await clusterArticlesForBriefing(ai, articles, {
    preferenceSummary,
    language: settings.language,
    model,
  });

  if (clusters.length === 0) {
    return {
      date: dateStr,
      generatedAt: new Date().toISOString(),
      model,
      lead:
        settings.language === "en"
          ? "No scored articles available yet."
          : "Noch keine bewerteten Artikel für heute vorhanden.",
      signals: [],
      deepDives: [],
    };
  }

  const topClusters = clusters.slice(0, 18);
  const clusterMap = new Map(topClusters.map((c) => [c.clusterId, c]));
  const articleToCluster = new Map<number, StoryCluster>();
  for (const c of topClusters) {
    if (!articleToCluster.has(c.primaryArticle.id)) {
      articleToCluster.set(c.primaryArticle.id, c);
    }
  }

  // Stage 2: Pre-fetch extracted full text for top distinct story clusters
  const extractIds = selectArticleIdsForExtraction(topClusters);
  const articleLookup = new Map(articles.map((a) => [a.id, a]));
  const fullTexts = await Promise.all(
    extractIds.map(async (articleId) => {
      const content = await extractAndGetContent(articleId);
      const fallbackSummary = articleLookup.get(articleId)?.summary || "";
      return {
        articleId,
        fullText: content ? content.slice(0, 8000) : fallbackSummary,
      };
    })
  );
  const fullTextMap = new Map(fullTexts.map((f) => [f.articleId, f.fullText]));

  const clusterInput = topClusters.map((c) => ({
    clusterId: c.clusterId,
    topic: c.topic,
    ...(c.focus ? { focus: c.focus } : {}),
    isMultiTopicSplit: c.isMultiTopicSplit,
    score: c.score,
    sourceCount: c.sources.length,
    sources: c.sources.map(({ article, angle }) => ({
      articleId: article.id,
      source: article.feedName,
      title: article.title,
      link: article.link,
      score: article.score,
      published: article.published,
      ...(angle ? { angle } : {}),
      topics: article.topics,
      summary: article.summary,
      explanation: article.explanation,
      extractedFullText: fullTextMap.get(article.id) || undefined,
    })),
  }));

  const briefingStyle = settings.briefingStyle?.trim();
  const styleSection = briefingStyle
    ? `\nBriefing style profile (follow this tone, technical depth, and density):\n${briefingStyle}\n`
    : "";

  // Stage 3: Synthesize Briefing Signals & Deep Dives from atomic StoryClusters
  const prompt = `You are a sharp, zero-fluff senior AI engineering editor writing a calm morning briefing in ${langLabel} for an experienced software developer.

Reader profile:
${preferenceSummary || "Experienced software engineer focused on LLMs, AI coding tools, agent harnesses, MCP, and AI-assisted SDLC workflows. Avoids beginner tutorials and hype."}
${styleSection}
Today's date: ${dateStr}

Pre-clustered candidate stories (JSON). Each cluster represents ONE focused topic/event and may combine multiple sources (e.g. official blog + analysis + discussion):
${JSON.stringify(clusterInput, null, 2)}

Return ONLY valid JSON matching this exact schema:
{
  "lead": "1-2 nüchterne, sachliche Sätze, die kurz benennen, worum sich die heutigen Artikel und Releases konkret drehen (z. B. 'Heute geht es vor allem um ...'). KEINE pathetischen Makro-Behauptungen wie 'Der Fokus verschiebt sich heute von X zu Y' oder 'Die Branche bewegt sich heute hin zu...'. Kein Hype, keine Emojis.",
  "signals": [
    {
      "clusterId": "c1",
      "category": "Models & APIs" | "AI Coding & Tools" | "SDLC & Workflows" | "Engineering",
      "title": "Focused, crisp single-topic headline in ${langLabel}",
      "tldr": "Exactly 2 crisp, information-dense sentences in ${langLabel} synthesizing all sources in this cluster.",
      "relevance": "1 concise sentence explaining the concrete practical angle for this reader."
    }
  ],
  "deepDives": [
    {
      "clusterId": "c1",
      "title": "Focused single-topic title in ${langLabel}",
      "coreIdea": "2-4 dense, concrete sentences explaining what was actually built, changed, or discovered.",
      "sdlcImpact": "2-3 sentences on concrete impact for AI coding tools, agent workflows, architecture, or SDLC.",
      "tradeoffs": "1-2 honest sentences on caveats, limitations, or hype vs. reality.",
      "keyTakeaways": ["Short concrete bullet 1", "Short concrete bullet 2", "Short concrete bullet 3"]
    }
  ]
}

Rules:
- ONE topic per Signal and ONE topic per Deep Dive: NEVER mix unrelated topics into one signal or deep dive.
- If a cluster includes a "focus" field (split from a multi-topic roundup/newsletter), cover ONLY that specific focused topic and completely ignore all unrelated topics mentioned in the roundup article.
- When a cluster has multiple sources (sourceCount > 1), synthesize the strongest concrete facts and perspectives across all of its sources into ONE dense signal/deep dive.
- Dynamic length: select only genuinely high-signal, non-redundant clusters for "signals" (e.g., 2–4 on quiet days, up to 8 on major release days). Never emit the same clusterId twice. Never pad with weak filler.
- Select 1 to 2 strongest single-topic clusters (preferring those with extractedFullText and non-roundup primary sources) for "deepDives".
- Write in crisp, natural ${langLabel}. Keep technical terms (LLM, MCP, SDLC, evals, agent harness) in English where natural.
- Copy clusterId verbatim from the input — never invent clusterIds.`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.3,
    },
  });

  const raw = stripJsonFences(response.text || "{}");
  const parsed = JSON.parse(raw) as {
    lead?: string;
    signals?: Array<{
      clusterId?: string;
      articleId?: number;
      category?: string;
      title?: string;
      tldr?: string;
      relevance?: string;
    }>;
    deepDives?: Array<{
      clusterId?: string;
      articleId?: number;
      title?: string;
      coreIdea?: string;
      sdlcImpact?: string;
      tradeoffs?: string;
      keyTakeaways?: string[];
    }>;
  };

  const resolveCluster = (item: { clusterId?: string; articleId?: number }): StoryCluster | undefined => {
    if (item.clusterId && clusterMap.has(item.clusterId)) {
      return clusterMap.get(item.clusterId);
    }
    if (typeof item.articleId === "number") {
      return articleToCluster.get(item.articleId);
    }
    return undefined;
  };

  const now = new Date().toISOString();

  const usedSignalClusters = new Set<string>();
  const signals: BriefingSignal[] = [];
  for (const s of Array.isArray(parsed.signals) ? parsed.signals : []) {
    const cluster = resolveCluster(s);
    if (!cluster || usedSignalClusters.has(cluster.clusterId)) continue;
    usedSignalClusters.add(cluster.clusterId);

    const sources = toSignalSources(cluster);
    signals.push({
      articleId: cluster.primaryArticle.id,
      category: normalizeCategory(s.category),
      title: s.title?.trim() || cluster.topic,
      link: cluster.primaryArticle.link,
      source: cluster.primaryArticle.feedName,
      score: cluster.score,
      tldr: s.tldr?.trim() || cluster.primaryArticle.summary,
      relevance: s.relevance?.trim() || "",
      ...(sources.length > 1 ? { sources } : {}),
    });
  }

  const usedDeepDiveClusters = new Set<string>();
  const deepDives: DeepDive[] = [];
  for (const d of Array.isArray(parsed.deepDives) ? parsed.deepDives : []) {
    const cluster = resolveCluster(d);
    if (!cluster || usedDeepDiveClusters.has(cluster.clusterId)) continue;
    usedDeepDiveClusters.add(cluster.clusterId);

    const sources = toSignalSources(cluster);
    deepDives.push({
      articleId: cluster.primaryArticle.id,
      title: d.title?.trim() || cluster.topic,
      source: cluster.primaryArticle.feedName,
      link: cluster.primaryArticle.link,
      score: cluster.score,
      coreIdea: d.coreIdea?.trim() || cluster.primaryArticle.summary,
      sdlcImpact: d.sdlcImpact?.trim() || "",
      tradeoffs: d.tradeoffs?.trim() || "",
      keyTakeaways: Array.isArray(d.keyTakeaways)
        ? d.keyTakeaways.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        : [],
      generatedAt: now,
      ...(sources.length > 1 ? { sources } : {}),
    });
  }

  return {
    date: dateStr,
    generatedAt: now,
    model,
    lead: parsed.lead || "",
    signals,
    deepDives,
  };
}

export async function generateSingleDeepDive(
  article: Article,
  fullText: string,
  preferenceSummary: string,
  opts?: {
    focusTopic?: string;
    sources?: SignalSource[];
    additionalTexts?: Array<{ source: string; title: string; text: string }>;
  }
): Promise<DeepDive> {
  const settings = getSettings();
  const model = settings.briefingModel || "gemini-4-hydrogen";
  const langLabel = settings.language === "en" ? "English" : "German";

  const focusSection = opts?.focusTopic
    ? `\nFocused topic scope (IMPORTANT: analyze ONLY this specific topic and ignore unrelated stories if the article is a multi-topic roundup):\n${opts.focusTopic}\n`
    : "";

  const extraSourcesSection =
    opts?.additionalTexts && opts.additionalTexts.length > 0
      ? `\nAdditional clustered sources covering the same story:\n${opts.additionalTexts
          .map((s) => `--- ${s.source}: ${s.title} ---\n${s.text.slice(0, 4500)}`)
          .join("\n\n")}\n`
      : "";

  const prompt = `You are a sharp, zero-fluff senior AI engineering editor writing a concise technical deep dive in ${langLabel}.

Reader profile:
${preferenceSummary || "Experienced software engineer focused on LLMs, AI coding tools, MCP, and AI-SDLC workflows."}
${focusSection}
Primary article metadata:
- Title: ${article.title}
- Source: ${article.feedName}
- URL: ${article.link}
- Score: ${article.score}
- Summary: ${article.summary}

Extracted primary article text:
${(fullText || article.summary).slice(0, 14000)}
${extraSourcesSection}
Return ONLY valid JSON matching this schema:
{
  "coreIdea": "3-4 information-dense sentences explaining the core technical mechanism, release, or argument.",
  "sdlcImpact": "2-3 sentences on how this affects daily AI coding, agent workflows, testing, or architecture.",
  "tradeoffs": "1-2 honest sentences on limitations, maturity, or caveats.",
  "keyTakeaways": ["Concrete takeaway 1", "Concrete takeaway 2", "Concrete takeaway 3"]
}

No fluff, no emojis, write in crisp ${langLabel}.`;

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.3,
    },
  });

  const raw = stripJsonFences(response.text || "{}");
  const parsed = JSON.parse(raw) as {
    coreIdea?: string;
    sdlcImpact?: string;
    tradeoffs?: string;
    keyTakeaways?: string[];
  };

  return {
    articleId: article.id,
    title: article.title,
    source: article.feedName,
    link: article.link,
    score: article.score,
    coreIdea: parsed.coreIdea || article.summary,
    sdlcImpact: parsed.sdlcImpact || "",
    tradeoffs: parsed.tradeoffs || "",
    keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways : [],
    generatedAt: new Date().toISOString(),
    ...(opts?.sources && opts.sources.length > 1 ? { sources: opts.sources } : {}),
  };
}

export async function refinePreferenceProfile(
  currentProfile: string,
  instruction?: string
): Promise<{
  proposedProfile: string;
  changeSummary: string;
  byteLength: number;
}> {
  const settings = getSettings();
  const model = settings.briefingModel || "gemini-4-hydrogen";
  const isCompressOnly = !instruction?.trim();

  const prompt = `You are a precision curator maintaining a compact Newscope RSS scoring profile for a senior software engineer.

Newscope enforces a HARD limit of 1000 UTF-8 bytes on the preference summary. Your job is to ${
    isCompressOnly
      ? "compress and deduplicate the existing profile into ultra-dense, high-signal bullet points without losing any core preference or avoidance"
      : "apply the user's instruction to the existing profile while keeping the entire profile compact, consolidated, and strictly under 850 UTF-8 bytes"
  }.

Current profile (${utf8ByteLength(currentProfile)} UTF-8 bytes):
${currentProfile || "(Empty profile)"}
${instruction ? `\nUser instruction:\n"${instruction.trim()}"\n` : ""}
Return ONLY valid JSON matching this exact schema:
{
  "context": "1 crisp line (max 120 chars) describing reader role & signal bar",
  "prefers": ["Short, high-signal topic/angle bullet 1", "Short bullet 2"],
  "avoids": ["Short anti-preference bullet 1", "Short bullet 2"],
  "changeSummary": "1 short German sentence summarizing what was updated or compressed."
}

Rules:
- Keep the serialized result STRICTLY <= 850 UTF-8 bytes (target 500-800 bytes so there is headroom for future updates).
- Write bullets in crisp, telegraphic English (e.g. "AI coding agents & harnesses (Claude Code, MCP, evals)" instead of multi-sentence prose) unless the user explicitly asks for German.
- Preserve all existing core preferences and avoidances unless the user asks to remove/replace them; merge overlapping points instead of letting the list bloat.
- Aim for 4-8 concise bullets in "prefers" and 3-6 concise bullets in "avoids".
- No markdown bolding (**), no fluff, no filler phrases, no emojis.`;

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.2,
    },
  });

  const raw = stripJsonFences(response.text || "{}");
  const parsed = JSON.parse(raw) as {
    context?: string;
    prefers?: string[];
    avoids?: string[];
    changeSummary?: string;
  };

  let serialized = serializePreferenceProfile({
    context: typeof parsed.context === "string" ? parsed.context : "",
    prefers: Array.isArray(parsed.prefers)
      ? parsed.prefers.filter((s): s is string => typeof s === "string")
      : [],
    avoids: Array.isArray(parsed.avoids)
      ? parsed.avoids.filter((s): s is string => typeof s === "string")
      : [],
  });

  if (!serialized.trim()) {
    serialized = serializePreferenceProfile(parsePreferenceProfile(currentProfile));
  }

  const proposedProfile = clampUtf8Bytes(serialized, 980);
  return {
    proposedProfile,
    changeSummary:
      parsed.changeSummary?.trim() ||
      (isCompressOnly
        ? "Profil verlustfrei komprimiert."
        : "Profil anhand deiner Anweisung aktualisiert und verdichtet."),
    byteLength: utf8ByteLength(proposedProfile),
  };
}
