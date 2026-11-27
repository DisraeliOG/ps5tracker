export type PS5ModelId = "ps5-slim-disc" | "ps5-slim-digital" | "ps5-pro" | "ps5-bundle";

export type VersionType = "uae_official" | "international" | "unknown";

export type CheckStatus = "ok" | "manual_required" | "error" | "pending";

export type DisplayCurrency = "USD" | "RUB" | "EUR";

export interface PS5Model {
  id: PS5ModelId;
  name: string;
  shortName: string;
  msrpAed: number;
  description: string;
}

export interface RetailerPhone {
  mallId: string;
  label: string;
  phone: string;
  locationNote?: string;
}

export interface Retailer {
  id: string;
  name: string;
  domain: string;
  baseUrl: string;
  vatRefundPartner: boolean;
  defaultVersionType: VersionType;
  purchaseLimitNote: string;
  mallIds: string[];
  isOfflineOnly?: boolean;
  branchPhones?: RetailerPhone[];
}

export interface DubaiMall {
  id: string;
  name: string;
  area: string;
  metroInfo: string;
  lat: number;
  lng: number;
  googleMapsUrl: string;
  appleMapsUrl: string;
  notes?: string;
}

export interface Listing {
  id: string;
  retailerId: string;
  modelId: PS5ModelId;
  title: string;
  url: string;
  searchUrl: string;
  versionType: VersionType;
  priceAed: number | null;
  originalPriceAed: number | null;
  inStockOnline: boolean;
  pickupAvailable: boolean;
  pickupMalls: string[];
  checkStatus: CheckStatus;
  statusMessage: string | null;
  lastCheckedAt: string | null;
  vatRefundEligible: boolean;
  isCustom: boolean;
}

export interface PriceSnapshot {
  id: string;
  listingId: string;
  priceAed: number | null;
  inStockOnline: boolean;
  pickupAvailable: boolean;
  checkedAt: string;
}

export interface AlertRule {
  id: string;
  name: string;
  modelId: PS5ModelId | "all";
  maxPriceAed: number | null;
  requirePickup: boolean;
  uaeOfficialOnly: boolean;
  mallIds: string[];
  enabled: boolean;
  cooldownMinutes: number;
  lastTriggeredAt: string | null;
}

export interface PurchaseRecord {
  id: string;
  modelId: PS5ModelId;
  retailerId: string;
  mallId: string | null;
  priceAed: number;
  vatRefundedAed: number;
  versionType: VersionType;
  notes: string;
  purchasedAt: string;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
  createdAt: string;
}

export interface AlertLogEntry {
  id: string;
  ruleId: string;
  listingId: string;
  channel: "telegram" | "webpush" | "both";
  message: string;
  sentAt: string;
}

export interface AppSettings {
  targetCount: number;
  displayCurrency: DisplayCurrency;
  ratesPerAed: Record<DisplayCurrency, number>;
  vatRefundRate: number; // ~0.0425 net after Planet Tax Free admin fee (5% gross UAE VAT)
  tripStart: string;
  tripEnd: string;
}

export interface TrackerDatabaseState {
  listings: Listing[];
  snapshots: PriceSnapshot[];
  alertRules: AlertRule[];
  purchases: PurchaseRecord[];
  pushSubscriptions: PushSubscriptionRecord[];
  alertLogs: AlertLogEntry[];
  settings: AppSettings;
}
