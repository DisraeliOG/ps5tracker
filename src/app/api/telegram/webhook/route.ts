import { NextRequest, NextResponse } from "next/server";
import { formatAed } from "@/lib/format";
import { sendTelegramMessage } from "@/lib/notifications/telegram";
import { DUBAI_MALLS, PS5_MODELS, RETAILERS } from "@/lib/seed";
import { getTrackerState } from "@/lib/storage";

export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (secret) {
    const headerSecret = req.headers.get("x-telegram-bot-api-secret-token");
    if (headerSecret !== secret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const update = (await req.json().catch(() => ({}))) as {
    message?: { chat?: { id?: number | string }; text?: string };
  };
  const chatId = update.message?.chat?.id ? String(update.message.chat.id) : null;
  const text = (update.message?.text ?? "").trim().toLowerCase();

  if (!chatId || !text) {
    return NextResponse.json({ ok: true });
  }

  const state = await getTrackerState();

  if (text.startsWith("/best") || text.startsWith("/status")) {
    const inStock = state.listings
      .filter((l) => l.inStockOnline || l.pickupAvailable)
      .sort((a, b) => (a.priceAed ?? 99999) - (b.priceAed ?? 99999))
      .slice(0, 6);

    if (inStock.length === 0) {
      await sendTelegramMessage(
        "⏳ Пока нет подтверждённых позиций в наличии. Откройте дашборд или запустите проверку.",
        chatId
      );
    } else {
      const lines = inStock.map((l) => {
        const model = PS5_MODELS.find((m) => m.id === l.modelId)?.shortName ?? l.modelId;
        const retailer = RETAILERS.find((r) => r.id === l.retailerId)?.name ?? l.retailerId;
        const pickup = l.pickupAvailable ? "🏬 Самовывоз" : "🚚 Онлайн";
        return `• <b>${model}</b> — ${formatAed(l.priceAed)} (${retailer}, ${pickup})\n  <a href="${l.url}">Открыть</a>`;
      });
      await sendTelegramMessage(
        `🎮 <b>Лучшие предложения PS5 в Дубае:</b>\n\n${lines.join("\n")}`,
        chatId
      );
    }
  } else if (text.startsWith("/malls")) {
    const mallLines = DUBAI_MALLS.map(
      (m) => `• <b>${m.name}</b> (${m.area}) — <a href="${m.googleMapsUrl}">Карта</a>`
    );
    await sendTelegramMessage(
      `🏬 <b>Ключевые моллы Дубая для покупки PS5:</b>\n\n${mallLines.join("\n")}`,
      chatId
    );
  } else {
    await sendTelegramMessage(
      "Команды бота:\n/best — лучшие предложения в наличии\n/status — статус трекера\n/malls — моллы Дубая со ссылками на карты",
      chatId
    );
  }

  return NextResponse.json({ ok: true });
}
