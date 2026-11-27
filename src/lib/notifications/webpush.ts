import webpush from "web-push";
import { PushSubscriptionRecord } from "../types";

export function isWebPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
      process.env.VAPID_PRIVATE_KEY?.trim()
  );
}

function configureVapid(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@ps5tracker.local";

  if (!publicKey || !privateKey) {
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export async function sendWebPushBroadcast(
  subscriptions: PushSubscriptionRecord[],
  payload: {
    title: string;
    body: string;
    url?: string;
    tag?: string;
  }
): Promise<{
  sentCount: number;
  failedCount: number;
  expiredEndpoints: string[];
}> {
  if (!configureVapid() || subscriptions.length === 0) {
    return { sentCount: 0, failedCount: 0, expiredEndpoints: [] };
  }

  let sentCount = 0;
  let failedCount = 0;
  const expiredEndpoints: string[] = [];

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          JSON.stringify({
            title: payload.title,
            body: payload.body,
            url: payload.url || "/",
            tag: payload.tag || "ps5-alert",
          })
        );
        sentCount += 1;
      } catch (err: unknown) {
        failedCount += 1;
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        }
      }
    })
  );

  return { sentCount, failedCount, expiredEndpoints };
}
