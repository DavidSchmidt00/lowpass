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

export default async function HomePage() {
  const authed = await isAuthenticated();
  if (!authed) {
    return <LoginGate />;
  }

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
