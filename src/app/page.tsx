import { isAuthEnabled, isAuthenticated } from "@/lib/auth";
import { getBriefing, getTodayDateStr, listBriefingDates } from "@/lib/store";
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

  return (
    <BriefingApp
      initialToday={today}
      initialDates={dates}
      initialBriefing={initialBriefing}
      authEnabled={isAuthEnabled()}
    />
  );
}
