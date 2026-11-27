import crypto from "node:crypto";
import { evaluateAlertRules, formatAlertNotificationText } from "../alerts/engine";
import { sendTelegramMessage } from "../notifications/telegram";
import { sendWebPushBroadcast } from "../notifications/webpush";
import { RETAILERS } from "../seed";
import { getTrackerState, saveTrackerState } from "../storage";
import { AlertLogEntry, Listing, PriceSnapshot } from "../types";
import { fetchJumboListing } from "./jumbo";
import { parseRetailerHtml } from "./parser";

const OFFLINE_RETAILER_IDS = new Set(
  RETAILERS.filter((r) => r.isOfflineOnly).map((r) => r.id)
);

export type HtmlFetcher = (
  url: string,
  listing?: Listing
) => Promise<{
  html: string;
  status: number;
}>;

export async function defaultHttpFetcher(url: string): Promise<{
  html: string;
  status: number;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-AE,en-US;q=0.9,en;q=0.8",
        "Cache-Control": "no-cache",
      },
    });
    const html = await res.text();
    return { html, status: res.status };
  } finally {
    clearTimeout(timeout);
  }
}

export interface CheckRunSummary {
  checkedCount: number;
  okCount: number;
  manualRequiredCount: number;
  errorCount: number;
  alertsTriggered: number;
  checkedAt: string;
}

export async function runListingsCheck(options?: {
  listingId?: string;
  fetcher?: HtmlFetcher;
  dryRunNotifications?: boolean;
}): Promise<CheckRunSummary> {
  const fetcher = options?.fetcher ?? defaultHttpFetcher;
  const state = await getTrackerState();
  const now = new Date();
  const nowIso = now.toISOString();

  const previousMap = new Map<string, Listing>(
    state.listings.map((item) => [item.id, item])
  );

  const targetIds = options?.listingId
    ? new Set([options.listingId])
    : new Set(state.listings.map((l) => l.id));

  let okCount = 0;
  let manualRequiredCount = 0;
  let errorCount = 0;
  const newSnapshots: PriceSnapshot[] = [];

  const updatedListings: Listing[] = [];
  for (const listing of state.listings) {
    if (!targetIds.has(listing.id) || OFFLINE_RETAILER_IDS.has(listing.retailerId)) {
      updatedListings.push(listing);
      continue;
    }

    try {
      const jumboDirect =
        listing.retailerId === "jumbo"
          ? await fetchJumboListing(listing)
          : null;

      let parsed;
      let resolvedUrl = listing.url;
      let resolvedTitle = listing.title;

      if (jumboDirect) {
        parsed = jumboDirect;
        if (jumboDirect.resolvedUrl && !listing.isCustom) {
          resolvedUrl = jumboDirect.resolvedUrl;
        }
        if (jumboDirect.resolvedTitle && !listing.isCustom) {
          resolvedTitle = jumboDirect.resolvedTitle;
        }
      } else {
        const { html, status } = await fetcher(listing.url, listing);
        parsed = parseRetailerHtml(html, listing, status);
      }

      if (parsed.checkStatus === "ok") okCount += 1;
      else if (parsed.checkStatus === "manual_required") manualRequiredCount += 1;
      else errorCount += 1;

      const nextListing: Listing = {
        ...listing,
        title: resolvedTitle,
        url: resolvedUrl,
        priceAed: parsed.priceAed,
        originalPriceAed: parsed.originalPriceAed,
        inStockOnline: parsed.inStockOnline,
        pickupAvailable: parsed.pickupAvailable,
        pickupMalls: parsed.pickupMalls,
        versionType: parsed.versionType,
        checkStatus: parsed.checkStatus,
        statusMessage: parsed.statusMessage,
        lastCheckedAt: nowIso,
      };

      if (parsed.checkStatus === "ok" || parsed.priceAed !== null) {
        newSnapshots.push({
          id: crypto.randomUUID(),
          listingId: listing.id,
          priceAed: nextListing.priceAed,
          inStockOnline: nextListing.inStockOnline,
          pickupAvailable: nextListing.pickupAvailable,
          checkedAt: nowIso,
        });
      }

      updatedListings.push(nextListing);
    } catch (err) {
      errorCount += 1;
      updatedListings.push({
        ...listing,
        checkStatus: "error",
        statusMessage:
          err instanceof Error
            ? `Ошибка сети/таймаут (${err.message}) — проверьте вручную`
            : "Ошибка сети — проверьте вручную",
        lastCheckedAt: nowIso,
      });
    }

    // Gentle pacing to avoid triggering rate-limit 403/503 bursts
    await new Promise((r) => setTimeout(r, 200));
  }

  const onlyChecked = updatedListings.filter((l) => targetIds.has(l.id));
  const matches = evaluateAlertRules(state.alertRules, onlyChecked, previousMap, now);

  const triggeredRuleIds = new Set<string>();
  const newAlertLogs: AlertLogEntry[] = [];
  const expiredEndpoints = new Set<string>();

  if (!options?.dryRunNotifications && matches.length > 0) {
    for (const match of matches) {
      const formatted = formatAlertNotificationText(match, state.settings);
      const tgRes = await sendTelegramMessage(formatted.telegramHtml);
      const pushRes = await sendWebPushBroadcast(state.pushSubscriptions, {
        title: formatted.title,
        body: formatted.body,
        url: match.listing.url,
        tag: `ps5-${match.listing.id}`,
      });

      for (const ep of pushRes.expiredEndpoints) {
        expiredEndpoints.add(ep);
      }

      if (tgRes.ok || pushRes.sentCount > 0) {
        triggeredRuleIds.add(match.rule.id);
        newAlertLogs.push({
          id: crypto.randomUUID(),
          ruleId: match.rule.id,
          listingId: match.listing.id,
          channel:
            tgRes.ok && pushRes.sentCount > 0
              ? "both"
              : tgRes.ok
                ? "telegram"
                : "webpush",
          message: `${formatted.title} (${formatted.body})`,
          sentAt: nowIso,
        });
      }
    }
  }

  const nextRules = state.alertRules.map((rule) =>
    triggeredRuleIds.has(rule.id) ? { ...rule, lastTriggeredAt: nowIso } : rule
  );

  const nextSubs =
    expiredEndpoints.size > 0
      ? state.pushSubscriptions.filter((s) => !expiredEndpoints.has(s.endpoint))
      : state.pushSubscriptions;

  await saveTrackerState(
    {
      ...state,
      listings: updatedListings,
      alertRules: nextRules,
      pushSubscriptions: nextSubs,
      alertLogs: [...newAlertLogs, ...state.alertLogs].slice(0, 100),
    },
    newSnapshots
  );

  return {
    checkedCount: onlyChecked.filter((l) => !OFFLINE_RETAILER_IDS.has(l.retailerId)).length,
    okCount,
    manualRequiredCount,
    errorCount,
    alertsTriggered: newAlertLogs.length,
    checkedAt: nowIso,
  };
}
