import { Listing } from "../types";
import { ScrapeResult } from "./parser";

const JUMBO_CATALOG_BASE =
  "https://jumbo-electronics-prod.europe-west1.gcp.storefrontcloud.io/api/catalog/magento_en/product/_search";

const BUILTIN_JUMBO_SKU_MAP: Record<string, string> = {
  "jumbo-slim-disc": "CFI2016A01",
  "jumbo-slim-digital": "CFI2016B01FORTNITE",
  "jumbo-ps5-pro": "CFI7021B01YFC26",
};

interface JumboProductSource {
  name?: string;
  sku?: string;
  url_path?: string;
  price?: number;
  final_price?: number;
  price_incl_tax?: number;
  final_price_incl_tax?: number;
  special_price?: number;
  ClickAndCollect?: string | number;
  stock?: {
    qty?: number;
    is_in_stock?: boolean;
    stock_status?: number;
  };
}

export function mapJumboProductToScrapeResult(
  src: JumboProductSource,
  listing: Listing
): ScrapeResult & { resolvedUrl?: string; resolvedTitle?: string } {
  const rawPrice =
    src.final_price_incl_tax ??
    src.final_price ??
    src.price_incl_tax ??
    (src.special_price && src.special_price > 0 ? src.special_price : null) ??
    src.price ??
    null;

  const priceAed =
    typeof rawPrice === "number" && Number.isFinite(rawPrice) && rawPrice > 0
      ? Math.round(rawPrice)
      : listing.priceAed;

  const inStockOnline = Boolean(src.stock?.is_in_stock);
  const qty = typeof src.stock?.qty === "number" ? src.stock.qty : 0;
  const clickAndCollect = String(src.ClickAndCollect ?? "") === "1";
  const pickupAvailable = inStockOnline && clickAndCollect;

  const resolvedUrl = src.url_path
    ? `https://www.jumbo.ae/${src.url_path.replace(/^\/+/, "")}`
    : undefined;

  const statusMessage = inStockOnline
    ? pickupAvailable
      ? `В наличии (${qty > 0 ? `${qty} шт.` : "онлайн"}) + Click & Collect`
      : `В наличии онлайн (${qty > 0 ? `${qty} шт.` : "есть"})`
    : "Нет в наличии в Jumbo (цена по каталогу)";

  return {
    priceAed,
    originalPriceAed:
      src.price && priceAed && src.price > priceAed ? Math.round(src.price) : null,
    inStockOnline,
    pickupAvailable,
    pickupMalls: [],
    versionType: "uae_official",
    checkStatus: "ok",
    statusMessage,
    resolvedUrl,
    resolvedTitle: src.name ? `${src.name} — Jumbo UAE` : undefined,
  };
}

export async function fetchJumboListing(
  listing: Listing
): Promise<(ScrapeResult & { resolvedUrl?: string; resolvedTitle?: string }) | null> {
  if (listing.retailerId !== "jumbo") return null;

  const sku = BUILTIN_JUMBO_SKU_MAP[listing.id];
  const urlSlug = listing.url
    .replace(/^https?:\/\/(?:www\.)?jumbo\.ae\//i, "")
    .split("?")[0]
    .replace(/^\/+/, "");

  const query = sku
    ? `sku:${sku}`
    : urlSlug.endsWith(".html")
      ? `url_path:${urlSlug}`
      : null;

  if (!query) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(
      `${JUMBO_CATALOG_BASE}?q=${encodeURIComponent(query)}&size=5`,
      {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0",
        },
      }
    );
    if (!res.ok) return null;

    const json = (await res.json()) as {
      hits?: { hits?: Array<{ _source?: JumboProductSource }> };
    };
    const hit = json.hits?.hits?.[0]?._source;
    if (!hit) return null;

    return mapJumboProductToScrapeResult(hit, listing);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
