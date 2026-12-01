import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { fetchArticles } from "@/lib/newscope";
import { mergeFeedbackMap } from "@/lib/store";

export async function GET(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const rawMinScore = searchParams.get("minScore");
    const minScore = rawMinScore !== null ? Number(rawMinScore) : 5;
    const topic = searchParams.get("topic") || undefined;
    const feed = searchParams.get("feed") || undefined;
    const search = searchParams.get("search") || undefined;
    const sortParam = searchParams.get("sort");
    const sort =
      sortParam === "score" || sortParam === "source" || sortParam === "published"
        ? sortParam
        : "date";
    const page = Number(searchParams.get("page") || "1");

    const data = await fetchArticles({
      minScore: Number.isNaN(minScore) ? 5 : minScore,
      topic,
      feed,
      sort,
      page: Number.isNaN(page) ? 1 : page,
      search,
    });

    const nsVotes: Record<number, "like" | "dislike"> = {};
    for (const art of data.articles) {
      if (art.feedback) nsVotes[art.id] = art.feedback;
    }
    const feedbackMap = mergeFeedbackMap(nsVotes);
    const articles = data.articles.map((art) => ({
      ...art,
      feedback: art.feedback ?? feedbackMap[art.id] ?? null,
    }));

    return NextResponse.json({
      articles,
      topics: data.topics,
      feeds: data.feeds,
      hasMore: data.hasMore,
      totalCount: data.totalCount,
      page: data.page,
      feedbackMap,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load articles";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
