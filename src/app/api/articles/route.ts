import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { fetchArticles } from "@/lib/newscope";

export async function GET(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const minScore = Number(searchParams.get("minScore") || "5");
    const topic = searchParams.get("topic") || undefined;
    const feed = searchParams.get("feed") || undefined;
    const search = searchParams.get("search") || undefined;
    const sortParam = searchParams.get("sort");
    const sort =
      sortParam === "date" || sortParam === "source" ? sortParam : "score";
    const page = Number(searchParams.get("page") || "1");

    const data = await fetchArticles({
      minScore: Number.isNaN(minScore) ? 5 : minScore,
      topic,
      feed,
      sort,
      page: Number.isNaN(page) ? 1 : page,
      search,
    });

    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load articles";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
