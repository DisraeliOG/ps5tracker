import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isRequestAuthorized } from "@/lib/auth";
import { sendTelegramMessage } from "@/lib/notifications/telegram";
import { sendWebPushBroadcast } from "@/lib/notifications/webpush";
import { appendAlertLogs, getTrackerState, removePushSubscription } from "@/lib/storage";

export async function POST(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    channel?: "telegram" | "webpush" | "both";
  };
  const channel = body.channel ?? "both";
  const state = await getTrackerState();

  let telegramResult: { ok: boolean; error?: string } | null = null;
  let webPushResult: {
    sentCount: number;
    failedCount: number;
    expiredEndpoints: string[];
  } | null = null;

  if (channel === "telegram" || channel === "both") {
    telegramResult = await sendTelegramMessage(
      [
        "🧪 <b>Тест уведомления Dubai PS5 Tracker</b>",
        "Связь с Telegram-ботом работает! Когда PS5 появится в наличии или упадёт цена, вы получите такое сообщение с ссылкой и моллом.",
      ].join("\n")
    );
  }

  if (channel === "webpush" || channel === "both") {
    webPushResult = await sendWebPushBroadcast(state.pushSubscriptions, {
      title: "Тест Dubai PS5 Tracker",
      body: "Web Push работает! Уведомления о наличии PS5 будут приходить сюда.",
      url: "/",
      tag: "ps5-test",
    });

    for (const ep of webPushResult.expiredEndpoints) {
      await removePushSubscription(ep);
    }
  }

  if (telegramResult?.ok || (webPushResult && webPushResult.sentCount > 0)) {
    await appendAlertLogs([
      {
        id: crypto.randomUUID(),
        ruleId: "manual-test",
        listingId: "system",
        channel,
        message: "Тестовое уведомление отправлено вручную",
        sentAt: new Date().toISOString(),
      },
    ]);
  }

  return NextResponse.json({
    ok: true,
    telegramResult,
    webPushResult,
  });
}
