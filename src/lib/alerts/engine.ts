import { DUBAI_MALLS, PS5_MODELS, RETAILERS } from "../seed";
import { AlertRule, AppSettings, Listing } from "../types";
import { calculateNetAfterVat, formatAed, formatConverted, getVersionLabel } from "../format";

export interface AlertMatch {
  rule: AlertRule;
  listing: Listing;
  reason: string;
}

export function doesListingMatchRule(
  rule: AlertRule,
  listing: Listing,
  previousListing: Listing | undefined,
  now = new Date()
): { matched: boolean; reason: string } {
  if (!rule.enabled) {
    return { matched: false, reason: "Rule disabled" };
  }

  // Must actually be confirmed ok with a known price and available either online or pickup
  if (listing.checkStatus !== "ok" || listing.priceAed === null) {
    return { matched: false, reason: "Unconfirmed status or missing price" };
  }

  const hasAnyStock = listing.inStockOnline || listing.pickupAvailable;
  if (!hasAnyStock) {
    return { matched: false, reason: "Out of stock" };
  }

  if (rule.modelId !== "all" && listing.modelId !== rule.modelId) {
    return { matched: false, reason: "Model mismatch" };
  }

  if (rule.uaeOfficialOnly && listing.versionType !== "uae_official") {
    return { matched: false, reason: "Not UAE official" };
  }

  if (rule.requirePickup && !listing.pickupAvailable) {
    return { matched: false, reason: "Pickup required" };
  }

  if (rule.mallIds.length > 0) {
    const intersects = listing.pickupMalls.some((m) => rule.mallIds.includes(m));
    if (!intersects) {
      return { matched: false, reason: "Target mall not available" };
    }
  }

  if (rule.maxPriceAed !== null) {
    if (listing.priceAed === null || listing.priceAed > rule.maxPriceAed) {
      return { matched: false, reason: "Price above threshold" };
    }
  }

  // Check meaningful state transition or cooldown
  const wasAvailable = previousListing
    ? previousListing.inStockOnline || previousListing.pickupAvailable
    : false;
  const priceDropped =
    previousListing?.priceAed != null &&
    listing.priceAed != null &&
    listing.priceAed < previousListing.priceAed;
  const pickupNewlyAvailable = !previousListing?.pickupAvailable && listing.pickupAvailable;

  if (rule.lastTriggeredAt) {
    const lastTs = new Date(rule.lastTriggeredAt).getTime();
    const cooldownMs = Math.max(5, rule.cooldownMinutes) * 60 * 1000;
    const withinCooldown = now.getTime() - lastTs < cooldownMs;

    if (withinCooldown && !priceDropped && !pickupNewlyAvailable && wasAvailable) {
      return { matched: false, reason: "Within cooldown" };
    }
  }

  // Avoid firing repeatedly on every cron run if nothing improved
  if (wasAvailable && !priceDropped && !pickupNewlyAvailable && rule.lastTriggeredAt) {
    return { matched: false, reason: "Already notified for current availability/price" };
  }

  const reasons: string[] = [];
  if (!wasAvailable) reasons.push("появилась в наличии");
  if (pickupNewlyAvailable) reasons.push("открыт самовывоз в ТЦ");
  if (priceDropped && previousListing?.priceAed) {
    reasons.push(`цена снизилась (${previousListing.priceAed} → ${listing.priceAed} AED)`);
  }
  if (reasons.length === 0) {
    reasons.push("подходит под правило мониторинга");
  }

  return { matched: true, reason: reasons.join(", ") };
}

export function evaluateAlertRules(
  rules: AlertRule[],
  updatedListings: Listing[],
  previousMap: Map<string, Listing>,
  now = new Date()
): AlertMatch[] {
  const matches: AlertMatch[] = [];

  for (const rule of rules) {
    for (const listing of updatedListings) {
      const prev = previousMap.get(listing.id);
      const evaluation = doesListingMatchRule(rule, listing, prev, now);
      if (evaluation.matched) {
        matches.push({
          rule,
          listing,
          reason: evaluation.reason,
        });
      }
    }
  }

  return matches;
}

export function formatAlertNotificationText(
  match: AlertMatch,
  settings: AppSettings
): { title: string; body: string; telegramHtml: string } {
  const model = PS5_MODELS.find((m) => m.id === match.listing.modelId);
  const retailer = RETAILERS.find((r) => r.id === match.listing.retailerId);
  const versionInfo = getVersionLabel(match.listing.versionType);
  const { netPriceAed } = calculateNetAfterVat(
    match.listing.priceAed,
    match.listing.vatRefundEligible,
    settings.vatRefundRate
  );

  const mallNames = match.listing.pickupMalls
    .map((id) => DUBAI_MALLS.find((m) => m.id === id)?.name ?? id)
    .join(", ");

  const priceStr = formatAed(match.listing.priceAed);
  const convertedStr = formatConverted(
    match.listing.priceAed,
    settings.displayCurrency,
    settings.ratesPerAed
  );
  const netStr = netPriceAed ? `~${formatAed(netPriceAed)} после Tax Free` : "";

  const title = `PS5 в Дубае: ${model?.shortName ?? match.listing.modelId} — ${priceStr}`;
  const body = [
    `${retailer?.name ?? match.listing.retailerId} (${versionInfo.shortLabel})`,
    `${match.reason}`,
    mallNames ? `Самовывоз: ${mallNames}` : match.listing.pickupAvailable ? "Доступен самовывоз в ТЦ" : "Онлайн-заказ",
    netStr,
  ]
    .filter(Boolean)
    .join(" • ");

  const telegramHtml = [
    `🎮 <b>${escapeHtml(title)}</b>`,
    `🏪 Магазин: <b>${escapeHtml(retailer?.name ?? match.listing.retailerId)}</b> (${escapeHtml(versionInfo.label)})`,
    `💰 Цена: <b>${escapeHtml(priceStr)}</b> (${escapeHtml(convertedStr)})${netStr ? ` · ${escapeHtml(netStr)}` : ""}`,
    `📍 Причина: ${escapeHtml(match.reason)}`,
    mallNames
      ? `🏬 Моллы: <b>${escapeHtml(mallNames)}</b>`
      : match.listing.pickupAvailable
        ? "🏬 Самовывоз: уточните ближайший филиал на странице"
        : "🚚 Доступна доставка по Дубаю",
    `🔗 <a href="${match.listing.url}">Открыть товар / забронировать</a>`,
  ].join("\n");

  return { title, body, telegramHtml };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
