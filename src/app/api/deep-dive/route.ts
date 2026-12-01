import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { generateSingleDeepDive } from "@/lib/gemini";
import { extractAndGetContent, getPreferences } from "@/lib/newscope";
import { getDeepDive, saveDeepDive } from "@/lib/store";
import type { Article } from "@/lib/types";

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { article?: Article; force?: boolean };
    const article = body.article;
    if (!article?.id || !article?.title) {
      return NextResponse.json({ error: "Article required" }, { status: 400 });
    }

    if (!body.force) {
      const cached = getDeepDive(article.id);
      if (cached) {
        return NextResponse.json({ deepDive: cached, cached: true });
      }
    }

    const [fullText, prefs] = await Promise.all([
      extractAndGetContent(article.id),
      getPreferences().catch(() => ({
        summary: "",
        enabled: true,
        feedbackCount: 0,
        lastUpdate: null,
      })),
    ]);

    const deepDive = await generateSingleDeepDive(article, fullText, prefs.summary);
    saveDeepDive(deepDive);
    return NextResponse.json({ deepDive, cached: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate deep dive";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
