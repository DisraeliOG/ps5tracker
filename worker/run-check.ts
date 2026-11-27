import { defaultHttpFetcher, HtmlFetcher, runListingsCheck } from "../src/lib/scrapers/runner";
import { detectAntiBotHtml, parseRetailerHtml } from "../src/lib/scrapers/parser";
import { closeStorage } from "../src/lib/storage";

async function createWorkerFetcher(): Promise<{
  fetcher: HtmlFetcher;
  cleanup: () => Promise<void>;
}> {
  const usePlaywright = process.env.USE_PLAYWRIGHT === "true";
  if (!usePlaywright) {
    return {
      fetcher: defaultHttpFetcher,
      cleanup: async () => {},
    };
  }

  let browser: {
    newPage: () => Promise<{
      setExtraHTTPHeaders: (headers: Record<string, string>) => Promise<void>;
      goto: (url: string, opts: { waitUntil: string; timeout: number }) => Promise<{ status: () => number } | null>;
      waitForTimeout: (ms: number) => Promise<void>;
      content: () => Promise<string>;
      close: () => Promise<void>;
    }>;
    close: () => Promise<void>;
  } | null = null;

  try {
    // Dynamically import playwright only when installed in worker/CI
    const dynamicImport = new Function("m", "return import(m)") as (
      m: string
    ) => Promise<{ chromium: { launch: (opts: { headless: boolean }) => Promise<typeof browser> } }>;
    const pw = await dynamicImport("playwright");
    browser = await pw.chromium.launch({ headless: true });
    console.log("[worker] Playwright Chromium launched for JS-rendered pages");
  } catch {
    console.log("[worker] Playwright unavailable — using HTTP fetcher only");
    return {
      fetcher: defaultHttpFetcher,
      cleanup: async () => {},
    };
  }

  const fetcher: HtmlFetcher = async (url, listing) => {
    const firstTry = await defaultHttpFetcher(url).catch(() => null);
    if (firstTry && firstTry.status < 400 && !detectAntiBotHtml(firstTry.html, firstTry.status)) {
      if (listing) {
        const parsed = parseRetailerHtml(firstTry.html, listing, firstTry.status);
        if (parsed.checkStatus === "ok") {
          return firstTry;
        }
      }
    }

    if (!browser) {
      return firstTry ?? { html: "", status: 500 };
    }

    const page = await browser.newPage();
    try {
      await page.setExtraHTTPHeaders({
        "Accept-Language": "en-AE,en-US;q=0.9,en;q=0.8",
      });
      const response = await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 25000,
      });
      await page.waitForTimeout(2500);
      const html = await page.content();
      return {
        html,
        status: response ? response.status() : 200,
      };
    } finally {
      await page.close();
    }
  };

  return {
    fetcher,
    cleanup: async () => {
      if (browser) {
        await browser.close();
      }
    },
  };
}

async function main() {
  console.log(`[worker] Starting Dubai PS5 stock check at ${new Date().toISOString()}`);
  const { fetcher, cleanup } = await createWorkerFetcher();
  try {
    const summary = await runListingsCheck({ fetcher });
    console.log("[worker] Check summary:", JSON.stringify(summary, null, 2));
  } finally {
    await cleanup();
    await closeStorage();
  }
}

main().catch((err) => {
  console.error("[worker] Fatal error:", err);
  process.exit(1);
});
