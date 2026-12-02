export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const targetHour = Number(process.env.AUTO_BRIEFING_HOUR ?? "7");
  if (Number.isNaN(targetHour) || targetHour < 0 || targetHour > 23) return;

  let inFlight = false;

  const checkAndGenerate = async () => {
    if (inFlight) return;
    try {
      const tz = process.env.TZ || "Europe/Berlin";
      const hourStr = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        hour: "2-digit",
        hour12: false,
      }).format(new Date());
      const currentHour = Number(hourStr);
      if (currentHour < targetHour) return;

      const [
        { getBriefing, getSettings, getTodayDateStr, saveBriefing, saveDeepDive },
        { fetchFreshBriefingArticles },
        { getPreferences },
        { generateDailyBriefing },
        { sendBriefingPush },
      ] = await Promise.all([
        import("./lib/store"),
        import("./lib/briefing"),
        import("./lib/newscope"),
        import("./lib/gemini"),
        import("./lib/push"),
      ]);

      const today = getTodayDateStr();
      if (getBriefing(today)) return;

      inFlight = true;
      console.log(`[auto-briefing] Generating daily briefing for ${today}...`);
      const settings = getSettings();
      const [articles, prefs] = await Promise.all([
        fetchFreshBriefingArticles(settings.minScore, today),
        getPreferences().catch(() => ({
          summary: "",
          enabled: true,
          feedbackCount: 0,
          lastUpdate: null,
        })),
      ]);

      if (articles.length === 0) {
        console.log("[auto-briefing] No fresh scored articles yet, skipping.");
        return;
      }

      const briefing = await generateDailyBriefing(articles, prefs.summary, today);
      saveBriefing(briefing);
      for (const dd of briefing.deepDives) {
        saveDeepDive(dd);
      }
      console.log(`[auto-briefing] Saved briefing for ${today} (${briefing.signals.length} signals).`);

      const pushResult = await sendBriefingPush(briefing).catch((pushErr) => {
        console.error("[auto-briefing] Push notification failed:", pushErr);
        return { sent: 0, failed: 0 };
      });
      if (pushResult.sent > 0) {
        console.log(`[auto-briefing] Sent ${pushResult.sent} push notification(s).`);
      }
    } catch (err) {
      console.error("[auto-briefing] Failed:", err);
    } finally {
      inFlight = false;
    }
  };

  // Check every 15 minutes
  setInterval(() => {
    void checkAndGenerate();
  }, 15 * 60 * 1000);
}
