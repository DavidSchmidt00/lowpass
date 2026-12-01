import * as webpush from "web-push";
import {
  deletePushSubscription,
  getPushSubscriptions,
  getStoredVapidKeys,
  saveStoredVapidKeys,
} from "./store";
import type { DailyBriefing, PushSubscriptionRecord } from "./types";

let configured = false;
let cachedPublicKey = "";

function ensureVapidConfigured(): string {
  if (configured && cachedPublicKey) return cachedPublicKey;

  const subject = process.env.VAPID_SUBJECT || "mailto:briefing@localhost";
  let publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || "";
  let privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";

  if (!publicKey || !privateKey) {
    const stored = getStoredVapidKeys();
    if (stored) {
      publicKey = stored.publicKey;
      privateKey = stored.privateKey;
    } else {
      const generated = webpush.generateVAPIDKeys();
      publicKey = generated.publicKey;
      privateKey = generated.privateKey;
      saveStoredVapidKeys({ publicKey, privateKey });
    }
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  cachedPublicKey = publicKey;
  configured = true;
  return publicKey;
}

export function getVapidPublicKey(): string {
  return ensureVapidConfigured();
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

async function sendToSubscriptions(
  subs: PushSubscriptionRecord[],
  payload: PushPayload
): Promise<{ sent: number; failed: number }> {
  if (subs.length === 0) return { sent: 0, failed: 0 };
  ensureVapidConfigured();

  let sent = 0;
  let failed = 0;
  const serialized = JSON.stringify(payload);

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            expirationTime: sub.expirationTime ?? null,
            keys: sub.keys,
          },
          serialized
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          deletePushSubscription(sub.endpoint);
        }
      }
    })
  );

  return { sent, failed };
}

export async function sendBriefingPush(
  briefing: DailyBriefing
): Promise<{ sent: number; failed: number }> {
  const subs = getPushSubscriptions();
  if (subs.length === 0) return { sent: 0, failed: 0 };

  const topSignal = briefing.signals[0];
  const body = topSignal
    ? `${topSignal.title} (+${Math.max(0, briefing.signals.length - 1)} weitere)`
    : briefing.lead || "Dein heutiges AI-Briefing liegt bereit.";

  return sendToSubscriptions(subs, {
    title: "Briefing ist da",
    body,
    url: "/",
    tag: `briefing-${briefing.date}`,
  });
}

export async function sendTestPush(
  endpoint?: string
): Promise<{ sent: number; failed: number }> {
  const subs = getPushSubscriptions();
  const targets = endpoint ? subs.filter((s) => s.endpoint === endpoint) : subs;
  return sendToSubscriptions(targets, {
    title: "Briefing — Push aktiv",
    body: "Morgens sobald dein Briefing fertig ist, bekommst du hier Bescheid.",
    url: "/",
    tag: "briefing-test",
  });
}
