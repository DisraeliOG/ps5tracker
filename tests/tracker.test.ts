import { describe, expect, it } from "vitest";
import { evaluateAlertRules, formatAlertNotificationText } from "../src/lib/alerts/engine";
import { calculateNetAfterVat } from "../src/lib/format";
import { parseRetailerHtml } from "../src/lib/scrapers/parser";
import { createInitialAlertRules, createInitialListings, DEFAULT_SETTINGS } from "../src/lib/seed";
import { Listing } from "../src/lib/types";

describe("Retailer HTML parser", () => {
  const baseListing: Listing = {
    ...createInitialListings()[0],
    id: "test-jumbo-slim",
    modelId: "ps5-slim-disc",
  };

  it("extracts price, stock, and Dubai mall pickup from JSON-LD + page text", () => {
    const html = `
      <html>
        <head>
          <title>Sony PlayStation 5 Slim Disc - UAE Official | Jumbo</title>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Sony PlayStation 5 Slim Console Disc Edition",
              "offers": {
                "@type": "Offer",
                "priceCurrency": "AED",
                "price": "1949",
                "availability": "https://schema.org/InStock"
              }
            }
          </script>
        </head>
        <body>
          <h1>Sony PlayStation 5 Slim Console Disc Edition (UAE Official Warranty)</h1>
          <button>Add to Cart</button>
          <div>Click & Collect available today at Dubai Mall and Mall of the Emirates</div>
        </body>
      </html>
    `;

    const result = parseRetailerHtml(html, baseListing, 200);
    expect(result.checkStatus).toBe("ok");
    expect(result.priceAed).toBe(1949);
    expect(result.inStockOnline).toBe(true);
    expect(result.pickupAvailable).toBe(true);
    expect(result.pickupMalls).toContain("dubai-mall");
    expect(result.pickupMalls).toContain("mall-of-the-emirates");
    expect(result.versionType).toBe("uae_official");
  });

  it("marks Cloudflare/403 anti-bot responses as manual_required without bypassing", () => {
    const html = `<html><head><title>Just a moment...</title></head><body>cf-browser-verification</body></html>`;
    const result = parseRetailerHtml(html, baseListing, 403);
    expect(result.checkStatus).toBe("manual_required");
    expect(result.statusMessage).toContain("403");
  });

  it("extracts fallback AED price from meta tags when JSON-LD is absent", () => {
    const html = `
      <html>
        <head>
          <meta property="product:price:amount" content="2999" />
          <meta property="product:availability" content="in stock" />
        </head>
        <body><h1>PlayStation 5 Pro 2TB International Version</h1><button>Buy Now</button></body>
      </html>
    `;
    const proListing: Listing = {
      ...baseListing,
      modelId: "ps5-pro",
      versionType: "unknown",
    };
    const result = parseRetailerHtml(html, proListing, 200);
    expect(result.checkStatus).toBe("ok");
    expect(result.priceAed).toBe(2999);
    expect(result.inStockOnline).toBe(true);
    expect(result.versionType).toBe("international");
  });
});

describe("Alert rule engine", () => {
  it("triggers when console appears for pickup and formats Telegram HTML safely", () => {
    const rules = createInitialAlertRules();
    const prevListing = createInitialListings()[0];
    const nextListing: Listing = {
      ...prevListing,
      priceAed: 1920,
      inStockOnline: true,
      pickupAvailable: true,
      pickupMalls: ["dubai-mall"],
    };

    const prevMap = new Map([[prevListing.id, prevListing]]);
    const matches = evaluateAlertRules(rules, [nextListing], prevMap);
    expect(matches.length).toBeGreaterThanOrEqual(1);

    const formatted = formatAlertNotificationText(matches[0], DEFAULT_SETTINGS);
    expect(formatted.title).toContain("1,920 AED");
    expect(formatted.telegramHtml).toContain("The Dubai Mall");
    expect(formatted.telegramHtml).toContain("Tax Free");
  });

  it("respects cooldown and does not re-fire unchanged availability", () => {
    const now = new Date("2026-12-11T10:00:00Z");
    const rules = createInitialAlertRules().map((r) => ({
      ...r,
      lastTriggeredAt: "2026-12-11T09:45:00Z",
    }));
    const prevListing: Listing = {
      ...createInitialListings()[0],
      priceAed: 1920,
      inStockOnline: true,
      pickupAvailable: true,
      pickupMalls: ["dubai-mall"],
    };
    const nextListing: Listing = { ...prevListing };

    const matches = evaluateAlertRules(
      rules,
      [nextListing],
      new Map([[prevListing.id, prevListing]]),
      now
    );
    expect(matches).toHaveLength(0);
  });
});

describe("VAT & currency math", () => {
  it("calculates net price after Planet Tax Free refund for eligible stores", () => {
    const eligible = calculateNetAfterVat(2000, true, 0.0425);
    expect(eligible.estimatedRefundAed).toBe(85);
    expect(eligible.netPriceAed).toBe(1915);

    const ineligible = calculateNetAfterVat(2000, false, 0.0425);
    expect(ineligible.estimatedRefundAed).toBe(0);
    expect(ineligible.netPriceAed).toBe(2000);
  });
});
