import {
  AppSettings,
  DubaiMall,
  Listing,
  PS5Model,
  Retailer,
  TrackerDatabaseState,
} from "@/lib/types";

export interface StateApiResponse {
  state: Omit<TrackerDatabaseState, "pushSubscriptions"> & {
    pushSubscriptions: Array<{
      endpoint: string;
      userAgent?: string;
      createdAt: string;
    }>;
  };
  catalog: {
    models: PS5Model[];
    retailers: Retailer[];
    malls: DubaiMall[];
  };
  meta: {
    postgresConfigured: boolean;
    telegramConfigured: boolean;
    webPushConfigured: boolean;
    vapidPublicKey: string | null;
    pinProtectionEnabled: boolean;
    authorized: boolean;
    githubDispatchConfigured: boolean;
  };
}

export type AppTab = "monitor" | "malls" | "alerts" | "purchases";

export type { AppSettings, DubaiMall, Listing, PS5Model, Retailer };
