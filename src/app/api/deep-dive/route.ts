import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { generateSingleDeepDive } from "@/lib/gemini";
import { extractAndGetContent, getPreferences } from "@/lib/newscope";
import { getDeepDive, saveDeepDive } from "@/lib/store";
import type { Article, SignalSource } from "@/lib/types";

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      article?: Article;
      sources?: SignalSource[];
      focusTopic?: string;
      force?: boolean;
    };
    const article = body.article;
    if (!article?.id || !article?.title) {
      return NextResponse.json({ error: "Article required" }, { status: 400 });
    }

    const sources = Array.isArray(body.sources) ? body.sources : undefined;
    const focusTopic = body.focusTopic?.trim() || undefined;

    if (!body.force) {
      const cached = getDeepDive(article.id);
      const cacheMatchesFocus = !focusTopic || cached?.title === article.title;
      if (cached && cacheMatchesFocus) {
        return NextResponse.json({ deepDive: cached, cached: true });
      }
    }

    const secondarySources = (sources || [])
      .filter((s) => s.articleId && s.articleId !== article.id)
      .slice(0, 2);

    const [fullText, prefs, ...secondaryTexts] = await Promise.all([
      extractAndGetContent(article.id),
      getPreferences().catch(() => ({
        summary: "",
        enabled: true,
        feedbackCount: 0,
        lastUpdate: null,
      })),
      ...secondarySources.map((s) => extractAndGetContent(s.articleId).catch(() => "")),
    ]);

    const additionalTexts = secondarySources
      .map((s, idx) => ({
        source: s.source,
        title: s.title,
        text: secondaryTexts[idx] || "",
      }))
      .filter((item) => item.text.trim().length > 0);

    const deepDive = await generateSingleDeepDive(article, fullText, prefs.summary, {
      focusTopic,
      sources,
      additionalTexts,
    });
    saveDeepDive(deepDive);
    return NextResponse.json({ deepDive, cached: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate deep dive";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
