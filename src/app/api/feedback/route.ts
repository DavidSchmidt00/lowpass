import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { sendFeedback } from "@/lib/newscope";
import { saveFeedback } from "@/lib/store";

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      articleId?: number;
      action?: "like" | "dislike";
    };
    if (!body.articleId || (body.action !== "like" && body.action !== "dislike")) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    await sendFeedback(body.articleId, body.action);
    const feedbackMap = saveFeedback(body.articleId, body.action);
    return NextResponse.json({
      ok: true,
      articleId: body.articleId,
      action: body.action,
      feedbackMap,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit feedback";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
