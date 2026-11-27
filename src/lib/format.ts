import { AppSettings, DisplayCurrency, VersionType } from "./types";

export function formatAed(amount: number | null): string {
  if (amount === null || Number.isNaN(amount)) return "—";
  return `${Math.round(amount).toLocaleString("en-US")} AED`;
}

export function convertFromAed(
  amountAed: number | null,
  currency: DisplayCurrency,
  rates: Record<DisplayCurrency, number>
): number | null {
  if (amountAed === null || Number.isNaN(amountAed)) return null;
  const rate = rates[currency] ?? 1;
  return amountAed * rate;
}

export function formatConverted(
  amountAed: number | null,
  currency: DisplayCurrency,
  rates: Record<DisplayCurrency, number>
): string {
  const val = convertFromAed(amountAed, currency, rates);
  if (val === null) return "—";
  const rounded = Math.round(val);
  if (currency === "USD") return `$${rounded.toLocaleString("en-US")}`;
  if (currency === "EUR") return `€${rounded.toLocaleString("en-US")}`;
  return `${rounded.toLocaleString("ru-RU")} ₽`;
}

export function calculateNetAfterVat(
  priceAed: number | null,
  vatRefundEligible: boolean,
  vatRefundRate: number
): {
  grossVatAed: number | null;
  estimatedRefundAed: number | null;
  netPriceAed: number | null;
} {
  if (priceAed === null || Number.isNaN(priceAed)) {
    return { grossVatAed: null, estimatedRefundAed: null, netPriceAed: null };
  }
  // UAE 5% VAT is included in shelf price: base = price / 1.05, vat = price - base
  const grossVatAed = Math.round((priceAed - priceAed / 1.05) * 100) / 100;
  if (!vatRefundEligible) {
    return {
      grossVatAed,
      estimatedRefundAed: 0,
      netPriceAed: priceAed,
    };
  }
  const estimatedRefundAed = Math.round(priceAed * vatRefundRate);
  const netPriceAed = Math.max(0, Math.round(priceAed - estimatedRefundAed));
  return {
    grossVatAed,
    estimatedRefundAed,
    netPriceAed,
  };
}

export function formatRelativeTime(isoDate: string | null): string {
  if (!isoDate) return "не проверялось";
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return "неизвестно";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec} сек назад`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ч назад`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} дн назад`;
}

export function getVersionLabel(version: VersionType): {
  label: string;
  shortLabel: string;
  badgeTone: "official" | "intl" | "unknown";
} {
  switch (version) {
    case "uae_official":
      return {
        label: "Официальная UAE / GCC",
        shortLabel: "UAE/GCC",
        badgeTone: "official",
      };
    case "international":
      return {
        label: "International / Импорт",
        shortLabel: "Intl",
        badgeTone: "intl",
      };
    default:
      return {
        label: "Версия не указана",
        shortLabel: "Уточнить",
        badgeTone: "unknown",
      };
  }
}

export function getDubaiTripStatus(settings: AppSettings, now = new Date()): {
  dubaiTimeFormatted: string;
  tripStatusLabel: string;
} {
  const dubaiTimeFormatted = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);

  const start = new Date(`${settings.tripStart}T00:00:00+04:00`).getTime();
  const end = new Date(`${settings.tripEnd}T23:59:59+04:00`).getTime();
  const cur = now.getTime();

  let tripStatusLabel = "Поездка в Дубай";
  if (cur < start) {
    const days = Math.ceil((start - cur) / (1000 * 60 * 60 * 24));
    tripStatusLabel = `До вылета ${days} дн. (${settings.tripStart.slice(5)} — ${settings.tripEnd.slice(5)})`;
  } else if (cur <= end) {
    tripStatusLabel = "Вы в Дубае — режим охоты";
  } else {
    tripStatusLabel = "Поездка завершена";
  }

  return { dubaiTimeFormatted, tripStatusLabel };
}
