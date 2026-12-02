import { isAuthEnabled, isAuthenticated } from "@/lib/auth";
import { collectNewscopeFeedback } from "@/lib/newscope";
import {
  getBookmarksStore,
  getBriefing,
  getFeedbackMap,
  getReadMap,
  getTodayDateStr,
  hasFeedbackFile,
  listBriefingDates,
  mergeFeedbackMap,
} from "@/lib/store";
import { BriefingApp } from "@/components/BriefingApp";
import { LoginGate } from "@/components/LoginGate";

export const dynamic = "force-dynamic";

type ValidTab = "briefing" | "feed" | "saved" | "setup";

function parseInitialTab(raw?: string | string[]): ValidTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === "feed" || val === "saved" || val === "setup" || val === "briefing") {
    return val;
  }
  return "briefing";
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const authed = await isAuthenticated();
  if (!authed) {
    return <LoginGate />;
  }

  const resolvedSearchParams = await searchParams;
  const initialTab = parseInitialTab(resolvedSearchParams?.tab);

  const today = getTodayDateStr();
  const dates = listBriefingDates();
  const initialBriefing = getBriefing(today);
  const initialBookmarks = getBookmarksStore();
  const initialReadMap = getReadMap();

  let initialFeedback = getFeedbackMap();
  if (!hasFeedbackFile()) {
    try {
      const recovered = await collectNewscopeFeedback();
      initialFeedback = mergeFeedbackMap(recovered);
    } catch {
      // ignore if Newscope is momentarily unavailable
    }
  }

  return (
    <BriefingApp
      initialTab={initialTab}
      initialToday={today}
      initialDates={dates}
      initialBriefing={initialBriefing}
      initialFeedback={initialFeedback}
      initialBookmarks={initialBookmarks}
      initialReadMap={initialReadMap}
      authEnabled={isAuthEnabled()}
    />
  );
}
