import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { generateDailyBriefing } from "@/lib/gemini";
import { fetchArticles, getPreferences } from "@/lib/newscope";
import { sendBriefingPush } from "@/lib/push";
import {
  getBriefing,
  getFeedbackMap,
  getSettings,
  getTodayDateStr,
  listBriefingDates,
  saveBriefing,
  saveDeepDive,
} from "@/lib/store";

function hasValidCronAuth(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const authHeader = req.headers.get("authorization");
  return authHeader === `Bearer ${secret}`;
}

export async function GET(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const today = getTodayDateStr();
  const requestedDate = searchParams.get("date") || today;
  const dates = listBriefingDates();
  const briefing = getBriefing(requestedDate);

  return NextResponse.json({
    today,
    date: requestedDate,
    dates,
    briefing,
    feedbackMap: getFeedbackMap(),
  });
}

export async function POST(req: Request) {
  const isCron = hasValidCronAuth(req);
  if (!(await isAuthenticated()) && !isCron) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const settings = getSettings();
    const today = getTodayDateStr();
    const [{ articles }, prefs] = await Promise.all([
      fetchArticles({ minScore: settings.minScore, sort: "score", page: 1 }),
      getPreferences().catch(() => ({
        summary: "",
        enabled: true,
        feedbackCount: 0,
        lastUpdate: null,
      })),
    ]);

    const briefing = await generateDailyBriefing(articles, prefs.summary, today);
    saveBriefing(briefing);

    for (const dd of briefing.deepDives) {
      saveDeepDive(dd);
    }

    if (isCron) {
      await sendBriefingPush(briefing).catch((err) => {
        console.error("[briefing-cron] Push notification failed:", err);
      });
    }

    return NextResponse.json({
      today,
      date: today,
      dates: listBriefingDates(),
      briefing,
      feedbackMap: getFeedbackMap(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate briefing";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
