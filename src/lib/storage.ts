import fs from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";
import { createInitialDatabaseState } from "./seed";
import {
  AlertLogEntry,
  AlertRule,
  AppSettings,
  Listing,
  PriceSnapshot,
  PurchaseRecord,
  PushSubscriptionRecord,
  TrackerDatabaseState,
} from "./types";

const LOCAL_DB_PATH = path.join(process.cwd(), ".local-data", "db.json");

let memoryFallbackState: TrackerDatabaseState | null = null;
let pgPool: Pool | null = null;
let pgInitialized = false;

function getPgPool(): Pool | null {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;
  if (!pgPool) {
    pgPool = new Pool({
      connectionString,
      max: 5,
      ssl:
        connectionString.includes("localhost") || connectionString.includes("127.0.0.1")
          ? false
          : { rejectUnauthorized: false },
    });
  }
  return pgPool;
}

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export async function closeStorage(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
    pgInitialized = false;
  }
}

async function ensurePgSchema(pool: Pool): Promise<void> {
  if (pgInitialized) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tracker_kv_state (
      id TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS price_snapshots (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      price_aed NUMERIC,
      in_stock_online BOOLEAN NOT NULL DEFAULT FALSE,
      pickup_available BOOLEAN NOT NULL DEFAULT FALSE,
      checked_at TIMESTAMPTZ NOT NULL
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_price_snapshots_listing_checked
    ON price_snapshots (listing_id, checked_at DESC);
  `);
  pgInitialized = true;
}

function syncBuiltInListings(existing: Listing[], defaults: Listing[]): Listing[] {
  const defaultMap = new Map(defaults.map((d) => [d.id, d]));
  const existingIds = new Set(existing.map((e) => e.id));

  const updated = existing.map((item) => {
    if (item.isCustom) return item;
    const def = defaultMap.get(item.id);
    if (!def) return item;
    // Upgrade legacy category URLs on jumbo to direct SKU pages
    if (item.retailerId === "jumbo" && item.url.endsWith("/gaming/playstation-5-consoles")) {
      return { ...item, url: def.url, title: def.title };
    }
    return item;
  });

  for (const def of defaults) {
    if (!existingIds.has(def.id)) {
      updated.push(def);
    }
  }
  return updated;
}

async function readLocalState(): Promise<TrackerDatabaseState> {
  if (memoryFallbackState && process.env.VERCEL === "1") {
    return structuredClone(memoryFallbackState);
  }
  try {
    const raw = await fs.readFile(LOCAL_DB_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<TrackerDatabaseState>;
    const defaults = createInitialDatabaseState();
    return {
      listings: syncBuiltInListings(parsed.listings ?? defaults.listings, defaults.listings),
      snapshots: parsed.snapshots ?? defaults.snapshots,
      alertRules: parsed.alertRules ?? defaults.alertRules,
      purchases: parsed.purchases ?? defaults.purchases,
      pushSubscriptions: parsed.pushSubscriptions ?? defaults.pushSubscriptions,
      alertLogs: parsed.alertLogs ?? defaults.alertLogs,
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
        ratesPerAed: {
          ...defaults.settings.ratesPerAed,
          ...(parsed.settings?.ratesPerAed ?? {}),
        },
      },
    };
  } catch {
    const initial = createInitialDatabaseState();
    await writeLocalState(initial);
    return initial;
  }
}

async function writeLocalState(state: TrackerDatabaseState): Promise<void> {
  memoryFallbackState = structuredClone(state);
  try {
    await fs.mkdir(path.dirname(LOCAL_DB_PATH), { recursive: true });
    await fs.writeFile(LOCAL_DB_PATH, JSON.stringify(state, null, 2), "utf-8");
  } catch {
    // Ignore read-only filesystem on serverless preview without DATABASE_URL
  }
}

export async function getTrackerState(): Promise<TrackerDatabaseState> {
  const pool = getPgPool();
  if (!pool) {
    return readLocalState();
  }

  await ensurePgSchema(pool);
  const res = await pool.query<{ payload: TrackerDatabaseState }>(
    "SELECT payload FROM tracker_kv_state WHERE id = 'main' LIMIT 1"
  );

  if (res.rows.length === 0) {
    const initial = createInitialDatabaseState();
    await pool.query(
      "INSERT INTO tracker_kv_state (id, payload, updated_at) VALUES ('main', $1::jsonb, NOW()) ON CONFLICT (id) DO NOTHING",
      [JSON.stringify(initial)]
    );
    return initial;
  }

  const defaults = createInitialDatabaseState();
  const payload = res.rows[0].payload;
  const snapshotsRes = await pool.query<{
    id: string;
    listing_id: string;
    price_aed: string | null;
    in_stock_online: boolean;
    pickup_available: boolean;
    checked_at: Date;
  }>(
    "SELECT id, listing_id, price_aed, in_stock_online, pickup_available, checked_at FROM price_snapshots ORDER BY checked_at DESC LIMIT 500"
  );

  return {
    listings: syncBuiltInListings(payload.listings ?? defaults.listings, defaults.listings),
    snapshots: snapshotsRes.rows.map((row) => ({
      id: row.id,
      listingId: row.listing_id,
      priceAed: row.price_aed !== null ? Number(row.price_aed) : null,
      inStockOnline: row.in_stock_online,
      pickupAvailable: row.pickup_available,
      checkedAt: new Date(row.checked_at).toISOString(),
    })),
    alertRules: payload.alertRules ?? defaults.alertRules,
    purchases: payload.purchases ?? defaults.purchases,
    pushSubscriptions: payload.pushSubscriptions ?? defaults.pushSubscriptions,
    alertLogs: payload.alertLogs ?? defaults.alertLogs,
    settings: {
      ...defaults.settings,
      ...(payload.settings ?? {}),
      ratesPerAed: {
        ...defaults.settings.ratesPerAed,
        ...(payload.settings?.ratesPerAed ?? {}),
      },
    },
  };
}

export async function saveTrackerState(
  state: TrackerDatabaseState,
  newSnapshots: PriceSnapshot[] = []
): Promise<void> {
  // Keep latest 500 snapshots in local JSON mode
  const trimmedSnapshots = [...newSnapshots, ...state.snapshots].slice(0, 500);
  const nextState: TrackerDatabaseState = {
    ...state,
    snapshots: trimmedSnapshots,
  };

  const pool = getPgPool();
  if (!pool) {
    await writeLocalState(nextState);
    return;
  }

  await ensurePgSchema(pool);
  const payloadWithoutSnapshots: TrackerDatabaseState = {
    ...nextState,
    snapshots: [],
  };
  await pool.query(
    `INSERT INTO tracker_kv_state (id, payload, updated_at)
     VALUES ('main', $1::jsonb, NOW())
     ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
    [JSON.stringify(payloadWithoutSnapshots)]
  );

  for (const snap of newSnapshots) {
    await pool.query(
      `INSERT INTO price_snapshots (id, listing_id, price_aed, in_stock_online, pickup_available, checked_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [
        snap.id,
        snap.listingId,
        snap.priceAed,
        snap.inStockOnline,
        snap.pickupAvailable,
        snap.checkedAt,
      ]
    );
  }
}

export async function mutateTrackerState<T>(
  mutator: (state: TrackerDatabaseState) => Promise<{ state: TrackerDatabaseState; result: T; newSnapshots?: PriceSnapshot[] }> | { state: TrackerDatabaseState; result: T; newSnapshots?: PriceSnapshot[] }
): Promise<T> {
  const current = await getTrackerState();
  const { state, result, newSnapshots = [] } = await mutator(current);
  await saveTrackerState(state, newSnapshots);
  return result;
}

export async function upsertListing(listing: Listing): Promise<Listing[]> {
  return mutateTrackerState((state) => {
    const idx = state.listings.findIndex((item) => item.id === listing.id);
    const nextListings = [...state.listings];
    if (idx >= 0) {
      nextListings[idx] = listing;
    } else {
      nextListings.unshift(listing);
    }
    return { state: { ...state, listings: nextListings }, result: nextListings };
  });
}

export async function upsertAlertRule(rule: AlertRule): Promise<AlertRule[]> {
  return mutateTrackerState((state) => {
    const idx = state.alertRules.findIndex((r) => r.id === rule.id);
    const nextRules = [...state.alertRules];
    if (idx >= 0) {
      nextRules[idx] = rule;
    } else {
      nextRules.unshift(rule);
    }
    return { state: { ...state, alertRules: nextRules }, result: nextRules };
  });
}

export async function deleteAlertRule(ruleId: string): Promise<AlertRule[]> {
  return mutateTrackerState((state) => {
    const nextRules = state.alertRules.filter((r) => r.id !== ruleId);
    return { state: { ...state, alertRules: nextRules }, result: nextRules };
  });
}

export async function addPurchase(record: PurchaseRecord): Promise<PurchaseRecord[]> {
  return mutateTrackerState((state) => {
    const nextPurchases = [record, ...state.purchases];
    return { state: { ...state, purchases: nextPurchases }, result: nextPurchases };
  });
}

export async function deletePurchase(purchaseId: string): Promise<PurchaseRecord[]> {
  return mutateTrackerState((state) => {
    const nextPurchases = state.purchases.filter((p) => p.id !== purchaseId);
    return { state: { ...state, purchases: nextPurchases }, result: nextPurchases };
  });
}

export async function savePushSubscription(sub: PushSubscriptionRecord): Promise<PushSubscriptionRecord[]> {
  return mutateTrackerState((state) => {
    const filtered = state.pushSubscriptions.filter((s) => s.endpoint !== sub.endpoint);
    const nextSubs = [sub, ...filtered];
    return { state: { ...state, pushSubscriptions: nextSubs }, result: nextSubs };
  });
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  await mutateTrackerState((state) => ({
    state: {
      ...state,
      pushSubscriptions: state.pushSubscriptions.filter((s) => s.endpoint !== endpoint),
    },
    result: undefined,
  }));
}

export async function updateSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
  return mutateTrackerState((state) => {
    const nextSettings: AppSettings = {
      ...state.settings,
      ...partial,
      ratesPerAed: {
        ...state.settings.ratesPerAed,
        ...(partial.ratesPerAed ?? {}),
      },
    };
    return { state: { ...state, settings: nextSettings }, result: nextSettings };
  });
}

export async function appendAlertLogs(entries: AlertLogEntry[]): Promise<void> {
  if (entries.length === 0) return;
  await mutateTrackerState((state) => ({
    state: {
      ...state,
      alertLogs: [...entries, ...state.alertLogs].slice(0, 100),
    },
    result: undefined,
  }));
}
