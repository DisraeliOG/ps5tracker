import { NextRequest, NextResponse } from "next/server";
import { isPinProtectionEnabled, isRequestAuthorized } from "@/lib/auth";
import { isTelegramConfigured } from "@/lib/notifications/telegram";
import { isWebPushConfigured } from "@/lib/notifications/webpush";
import { DUBAI_MALLS, PS5_MODELS, RETAILERS } from "@/lib/seed";
import { getTrackerState, isPostgresConfigured } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const state = await getTrackerState();
  const authorized = await isRequestAuthorized(req);

  return NextResponse.json({
    state: {
      ...state,
      // Never expose raw push keys to unauthenticated browser callers
      pushSubscriptions: state.pushSubscriptions.map((s) => ({
        endpoint: s.endpoint,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
      })),
    },
    catalog: {
      models: PS5_MODELS,
      retailers: RETAILERS,
      malls: DUBAI_MALLS,
    },
    meta: {
      postgresConfigured: isPostgresConfigured(),
      telegramConfigured: isTelegramConfigured(),
      webPushConfigured: isWebPushConfigured(),
      vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null,
      pinProtectionEnabled: isPinProtectionEnabled(),
      authorized,
      githubDispatchConfigured: Boolean(
        process.env.GITHUB_WORKFLOW_TOKEN?.trim() && process.env.GITHUB_REPO?.trim()
      ),
    },
  });
}
