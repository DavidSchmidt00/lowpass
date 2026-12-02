import { GoogleGenAI } from "@google/genai";
import type { Article, DailyBriefing, DeepDive } from "./types";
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

  const briefingStyle = settings.briefingStyle?.trim();
  const styleSection = briefingStyle
    ? `\nBriefing style profile (follow this tone, technical depth, and density):\n${briefingStyle}\n`
    : "";

  const prompt = `You are a sharp, zero-fluff senior AI engineering editor writing a calm morning briefing in ${langLabel} for an experienced software developer.

Reader profile:
${preferenceSummary || "Experienced software engineer focused on LLMs, AI coding tools, agent harnesses, MCP, and AI-assisted SDLC workflows. Avoids beginner tutorials and hype."}
${styleSection}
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
