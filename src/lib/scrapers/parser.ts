import * as cheerio from "cheerio";
import { DUBAI_MALLS } from "../seed";
import { CheckStatus, Listing, PS5ModelId, VersionType } from "../types";

export interface ScrapeResult {
  priceAed: number | null;
  originalPriceAed: number | null;
  inStockOnline: boolean;
  pickupAvailable: boolean;
  pickupMalls: string[];
  versionType: VersionType;
  checkStatus: CheckStatus;
  statusMessage: string;
  detectedTitle?: string;
}

const ANTIBOT_PATTERNS = [
  /cf-browser-verification/i,
  /challenge-platform/i,
  /just a moment\.\.\./i,
  /attention required!\s*\|\s*cloudflare/i,
  /verify you are human/i,
  /access denied/i,
  /g-recaptcha/i,
  /hcaptcha/i,
  /datadome/i,
  /akamai.*reference/i,
];

const MALL_NAME_PATTERNS: Array<{ mallId: string; patterns: RegExp[] }> = [
  { mallId: "dubai-mall", patterns: [/dubai\s*mall/i] },
  {
    mallId: "mall-of-the-emirates",
    patterns: [/mall\s*of\s*the\s*emirates/i, /\bmoe\b/i],
  },
  {
    mallId: "deira-city-centre",
    patterns: [/deira\s*city\s*cent(?:re|er)/i, /city\s*cent(?:re|er)\s*deira/i],
  },
  {
    mallId: "mirdif-city-centre",
    patterns: [/mirdif\s*city\s*cent(?:re|er)/i, /city\s*cent(?:re|er)\s*mirdif/i],
  },
  { mallId: "ibn-battuta", patterns: [/ibn\s*battuta/i] },
  { mallId: "festival-city", patterns: [/festival\s*city/i] },
];

export function detectAntiBotHtml(html: string, httpStatus?: number): string | null {
  if (httpStatus === 403 || httpStatus === 429 || httpStatus === 503) {
    return `HTTP ${httpStatus}: сайт ограничил автопроверку — откройте ссылку вручную`;
  }
  for (const rx of ANTIBOT_PATTERNS) {
    if (rx.test(html)) {
      return "Обнаружена антибот/CAPTCHA-защита — проверьте наличие по прямой ссылке";
    }
  }
  return null;
}

function parseNumericPrice(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === "string") {
    const cleaned = raw.replace(/,/g, "").match(/(\d{3,5}(?:\.\d{1,2})?)/);
    if (cleaned) {
      const n = Number(cleaned[1]);
      if (Number.isFinite(n) && n >= 500 && n <= 10000) {
        return Math.round(n);
      }
    }
  }
  return null;
}

function isReasonablePs5Price(modelId: PS5ModelId, price: number | null): boolean {
  if (price === null) return false;
  // Filter out accessories/games/controllers (< 900 AED) or bogus large numbers
  if (modelId === "ps5-pro") return price >= 2100 && price <= 5500;
  return price >= 1100 && price <= 4500;
}

function extractJsonLdProducts($: cheerio.CheerioAPI): Array<{
  name?: string;
  price?: number | null;
  inStock?: boolean;
}> {
  const results: Array<{ name?: string; price?: number | null; inStock?: boolean }> = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    const text = $(el).text().trim();
    if (!text) return;
    try {
      const parsed = JSON.parse(text);
      const nodes = Array.isArray(parsed)
        ? parsed
        : parsed["@graph"] && Array.isArray(parsed["@graph"])
          ? parsed["@graph"]
          : [parsed];

      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const typeVal = String(node["@type"] ?? "").toLowerCase();
        if (!typeVal.includes("product")) continue;

        const offersRaw = node.offers;
        const offersList = Array.isArray(offersRaw) ? offersRaw : offersRaw ? [offersRaw] : [];
        let bestPrice: number | null = null;
        let anyInStock = false;

        for (const offer of offersList) {
          if (!offer || typeof offer !== "object") continue;
          const currency = String(offer.priceCurrency ?? "AED").toUpperCase();
          if (currency && currency !== "AED") continue;

          const p = parseNumericPrice(offer.price ?? offer.lowPrice);
          if (p !== null && (bestPrice === null || p < bestPrice)) {
            bestPrice = p;
          }
          const avail = String(offer.availability ?? "").toLowerCase();
          if (avail.includes("instock") || avail.includes("in_stock")) {
            anyInStock = true;
          }
        }

        results.push({
          name: typeof node.name === "string" ? node.name : undefined,
          price: bestPrice,
          inStock: anyInStock,
        });
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });

  return results;
}

export function detectVersionFromText(text: string, fallback: VersionType): VersionType {
  if (/\b(uae|gcc|middle\s*east|tra|official\s*warranty)\b/i.test(text)) {
    return "uae_official";
  }
  if (/\b(international\s*version|japanese\s*version|uk\s*version|us\s*version|import)\b/i.test(text)) {
    return "international";
  }
  return fallback;
}

function detectPickupMalls(text: string): { pickupAvailable: boolean; pickupMalls: string[] } {
  const hasPickupPhrase =
    /(collect\s*(?:in|from)\s*store|click\s*&\s*collect|click\s+and\s+collect|pick\s*up\s*(?:today|in\s*store)|available\s*in\s*stores?)/i.test(
      text
    );

  const negativePickupPhrase =
    /(out\s*of\s*stock\s*in\s*stores?|pickup\s*unavailable|not\s*available\s*for\s*pick\s*up)/i.test(
      text
    );

  const foundMalls: string[] = [];
  if (hasPickupPhrase && !negativePickupPhrase) {
    for (const entry of MALL_NAME_PATTERNS) {
      if (entry.patterns.some((rx) => rx.test(text))) {
        foundMalls.push(entry.mallId);
      }
    }
  }

  return {
    pickupAvailable: (hasPickupPhrase && !negativePickupPhrase) || foundMalls.length > 0,
    pickupMalls: foundMalls.filter((id) => DUBAI_MALLS.some((m) => m.id === id)),
  };
}

export function parseRetailerHtml(
  html: string,
  listing: Listing,
  httpStatus = 200
): ScrapeResult {
  const antiBotReason = detectAntiBotHtml(html, httpStatus);
  if (antiBotReason) {
    return {
      priceAed: listing.priceAed,
      originalPriceAed: listing.originalPriceAed,
      inStockOnline: listing.inStockOnline,
      pickupAvailable: listing.pickupAvailable,
      pickupMalls: listing.pickupMalls,
      versionType: listing.versionType,
      checkStatus: "manual_required",
      statusMessage: antiBotReason,
    };
  }

  const $ = cheerio.load(html);
  const pageTitle = $("title").text().trim() || $("h1").first().text().trim();
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();

  // 1. JSON-LD extraction (most reliable across Jumbo, Sharaf DG, Virgin, Emax)
  const jsonLdProducts = extractJsonLdProducts($);
  const matchedJsonLd = jsonLdProducts.find((p) => {
    if (!p.name) return isReasonablePs5Price(listing.modelId, p.price ?? null);
    const lower = p.name.toLowerCase();
    const isConsole = lower.includes("playstation 5") || lower.includes("ps5");
    const isNotAccessory = !/(controller|dualsense|headset|charging|cable|cover|stand|game)/i.test(lower);
    return isConsole && isNotAccessory && isReasonablePs5Price(listing.modelId, p.price ?? null);
  });

  // 2. Meta tags extraction
  const metaPrice = parseNumericPrice(
    $('meta[property="product:price:amount"]').attr("content") ||
      $('meta[property="og:price:amount"]').attr("content") ||
      $('[itemprop="price"]').attr("content")
  );
  const metaAvail = (
    $('meta[property="product:availability"]').attr("content") ||
    $('link[itemprop="availability"]').attr("href") ||
    ""
  ).toLowerCase();

  // 3. Fallback AED price regex scan near PS5 console mentions
  let regexPrice: number | null = null;
  const aedMatches = [...bodyText.matchAll(/(?:AED|د\.إ)\s*([1-9],?\d{3}(?:\.\d{2})?)/gi)];
  const candidatePrices = aedMatches
    .map((m) => parseNumericPrice(m[1]))
    .filter((p): p is number => isReasonablePs5Price(listing.modelId, p));
  if (candidatePrices.length > 0) {
    regexPrice = Math.min(...candidatePrices);
  }

  const resolvedPrice =
    (matchedJsonLd?.price && isReasonablePs5Price(listing.modelId, matchedJsonLd.price)
      ? matchedJsonLd.price
      : null) ??
    (metaPrice && isReasonablePs5Price(listing.modelId, metaPrice) ? metaPrice : null) ??
    regexPrice;

  const explicitOutOfStock =
    /(out\s*of\s*stock|currently\s*unavailable|sold\s*out|notify\s*me\s*when\s*available)/i.test(
      bodyText.slice(0, 12000)
    ) && !/(add\s*to\s*cart|buy\s*now|add\s*to\s*bag)/i.test(bodyText.slice(0, 12000));

  const explicitInStock =
    Boolean(matchedJsonLd?.inStock) ||
    metaAvail.includes("instock") ||
    /(add\s*to\s*cart|add\s*to\s*bag|buy\s*now|in\s*stock)/i.test(bodyText.slice(0, 12000));

  const inStockOnline = resolvedPrice !== null ? explicitInStock && !explicitOutOfStock : false;
  const pickupInfo = detectPickupMalls(bodyText);
  const versionType = detectVersionFromText(`${pageTitle} ${bodyText.slice(0, 4000)}`, listing.versionType);

  if (resolvedPrice === null && !explicitOutOfStock) {
    return {
      priceAed: listing.priceAed,
      originalPriceAed: listing.originalPriceAed,
      inStockOnline: false,
      pickupAvailable: false,
      pickupMalls: [],
      versionType,
      checkStatus: "manual_required",
      statusMessage: "Страница загрузилась без структурированной цены (возможен JS-рендер) — проверьте по ссылке",
      detectedTitle: matchedJsonLd?.name || pageTitle || undefined,
    };
  }

  return {
    priceAed: resolvedPrice,
    originalPriceAed: listing.originalPriceAed,
    inStockOnline,
    pickupAvailable: pickupInfo.pickupAvailable,
    pickupMalls: pickupInfo.pickupMalls,
    versionType,
    checkStatus: "ok",
    statusMessage: inStockOnline
      ? pickupInfo.pickupAvailable
        ? "В наличии онлайн и для самовывоза"
        : "В наличии онлайн"
      : "Нет в наличии онлайн",
    detectedTitle: matchedJsonLd?.name || pageTitle || undefined,
  };
}
