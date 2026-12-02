import { GoogleGenAI } from "@google/genai";
import type { Article, DailyBriefing, DeepDive } from "./types";
import { extractAndGetContent } from "./newscope";
import { getReferences, getSettings } from "./store";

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

export async function generateDailyBriefing(
  articles: Article[],
  preferenceSummary: string,
  dateStr: string
): Promise<DailyBriefing> {
  const settings = getSettings();
  const model = settings.briefingModel || "gemini-4-hydrogen";
  const langLabel = settings.language === "en" ? "English" : "German";

  // Pick top candidates (sorted by score desc, max 24)
  const candidates = [...articles]
    .sort((a, b) => b.score - a.score)
    .slice(0, 24);

  if (candidates.length === 0) {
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

  // Pre-fetch extracted full text for top 2 articles for rich deep dives
  const topForDeepDive = candidates.slice(0, 2);
  const fullTexts = await Promise.all(
    topForDeepDive.map(async (art) => {
      const content = await extractAndGetContent(art.id);
      return {
        articleId: art.id,
        fullText: content ? content.slice(0, 9000) : art.summary,
      };
    })
  );

  const fullTextMap = new Map(fullTexts.map((f) => [f.articleId, f.fullText]));

  const articleInput = candidates.map((a) => ({
    articleId: a.id,
    title: a.title,
    source: a.feedName,
    link: a.link,
    score: a.score,
    published: a.published,
    topics: a.topics,
    summary: a.summary,
    explanation: a.explanation,
    extractedFullText: fullTextMap.get(a.id) || undefined,
  }));

  const references = getReferences();
  const likedRefs = references.filter((r) => r.sentiment === "like");
  const dislikedRefs = references.filter((r) => r.sentiment === "dislike");
  const formatRef = (r: (typeof references)[number]) =>
    `- "${r.title}" (${r.source}): ${r.essence}${r.note ? ` [Note: ${r.note}]` : ""}`;

  const referencesSection =
    references.length > 0
      ? `\nFew-Shot Taste References (calibrate signal selection, technical depth, and tone to these real examples):\n${
          likedRefs.length > 0
            ? `Liked gold-standard examples:\n${likedRefs.map(formatRef).join("\n")}\n`
            : ""
        }${
          dislikedRefs.length > 0
            ? `Disliked anti-examples (avoid similar fluff/angles):\n${dislikedRefs.map(formatRef).join("\n")}\n`
            : ""
        }`
      : "";

  const briefingStyle = settings.briefingStyle?.trim();
  const styleSection = briefingStyle
    ? `\nBriefing style profile (follow this tone, technical depth, and density):\n${briefingStyle}\n`
    : "";

  const prompt = `You are a sharp, zero-fluff senior AI engineering editor writing a calm morning briefing in ${langLabel} for an experienced software developer.

Reader profile:
${preferenceSummary || "Experienced software engineer focused on LLMs, AI coding tools, agent harnesses, MCP, and AI-assisted SDLC workflows. Avoids beginner tutorials and hype."}
${styleSection}${referencesSection}
Today's date: ${dateStr}

Input articles (JSON):
${JSON.stringify(articleInput, null, 2)}

Return ONLY valid JSON matching this exact schema:
{
  "lead": "1-2 nüchterne, sachliche Sätze, die kurz benennen, worum sich die heutigen Artikel und Releases konkret drehen (z. B. 'Heute geht es vor allem um ...'). KEINE pathetischen Makro-Behauptungen wie 'Der Fokus verschiebt sich heute von X zu Y' oder 'Die Branche bewegt sich heute hin zu...'. Kein Hype, keine Emojis.",
  "signals": [
    {
      "articleId": 123,
      "category": "Models & APIs" | "AI Coding & Tools" | "SDLC & Workflows" | "Engineering",
      "title": "Exact or slightly tightened clear title",
      "link": "Exact original URL from input",
      "source": "Feed name",
      "score": 8.7,
      "tldr": "Exactly 2 crisp, information-dense sentences in ${langLabel}.",
      "relevance": "1 concise sentence explaining the concrete practical angle for this reader."
    }
  ],
  "deepDives": [
    {
      "articleId": 123,
      "title": "Article title",
      "source": "Feed name",
      "link": "Exact original URL",
      "score": 9.1,
      "coreIdea": "2-4 dense, concrete sentences explaining what was actually built, changed, or discovered.",
      "sdlcImpact": "2-3 sentences on concrete impact for AI coding tools, agent workflows, architecture, or SDLC.",
      "tradeoffs": "1-2 honest sentences on caveats, limitations, or hype vs. reality.",
      "keyTakeaways": ["Short concrete bullet 1", "Short concrete bullet 2", "Short concrete bullet 3"]
    }
  ]
}

Rules:
- Dynamic length: select only genuinely high-signal, non-redundant items for "signals" (e.g., 2–4 on quiet days, up to 8 on major release days). Never pad with weak filler just to hit a count.
- Select 1 to 2 strongest items (preferring those with extractedFullText) for "deepDives".
- Write in crisp, natural ${langLabel}. Keep technical terms (LLM, MCP, SDLC, evals, agent harness) in English where natural.
- Never invent URLs or articleIds — copy them verbatim from the input.`;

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
    lead?: string;
    signals?: DailyBriefing["signals"];
    deepDives?: Omit<DeepDive, "generatedAt">[];
  };

  const now = new Date().toISOString();
  return {
    date: dateStr,
    generatedAt: now,
    model,
    lead: parsed.lead || "",
    signals: Array.isArray(parsed.signals) ? parsed.signals : [],
    deepDives: Array.isArray(parsed.deepDives)
      ? parsed.deepDives.map((d) => ({ ...d, generatedAt: now }))
      : [],
  };
}

export async function generateSingleDeepDive(
  article: Article,
  fullText: string,
  preferenceSummary: string
): Promise<DeepDive> {
  const settings = getSettings();
  const model = settings.briefingModel || "gemini-4-hydrogen";
  const langLabel = settings.language === "en" ? "English" : "German";

  const prompt = `You are a sharp, zero-fluff senior AI engineering editor writing a concise technical deep dive in ${langLabel}.

Reader profile:
${preferenceSummary || "Experienced software engineer focused on LLMs, AI coding tools, MCP, and AI-SDLC workflows."}

Article metadata:
- Title: ${article.title}
- Source: ${article.feedName}
- URL: ${article.link}
- Score: ${article.score}
- Summary: ${article.summary}

Extracted article text:
${(fullText || article.summary).slice(0, 14000)}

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
  };
}
