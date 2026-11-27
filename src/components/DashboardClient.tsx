"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  Clock,
  Edit3,
  ExternalLink,
  History,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Unlock,
} from "lucide-react";
import {
  calculateNetAfterVat,
  formatAed,
  formatConverted,
  formatRelativeTime,
  getDubaiTripStatus,
  getVersionLabel,
} from "@/lib/format";
import { DisplayCurrency, Listing, PS5ModelId, VersionType } from "@/lib/types";
import { AlertsTab } from "./AlertsTab";
import {
  AddListingModal,
  HistoryModal,
  ManualUpdateModal,
  PinModal,
} from "./ListingModals";
import { MallsTab } from "./MallsTab";
import { TripTrackerTab } from "./TripTrackerTab";
import { AppTab, StateApiResponse } from "./types-client";

interface DashboardClientProps {
  initialData: StateApiResponse;
}

export function DashboardClient({ initialData }: DashboardClientProps) {
  const [data, setData] = useState<StateApiResponse>(initialData);
  const [activeTab, setActiveTab] = useState<AppTab>("monitor");

  // Filters
  const [modelFilter, setModelFilter] = useState<PS5ModelId | "all">("all");
  const [versionFilter, setVersionFilter] = useState<VersionType | "all">("all");
  const [stockFilter, setStockFilter] = useState<"all" | "in_stock" | "pickup">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Action states
  const [checking, setChecking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [historyListing, setHistoryListing] = useState<Listing | null>(null);
  const [showPinModal, setShowPinModal] = useState(false);

  const refreshState = useCallback(async () => {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as StateApiResponse;
      setData(json);
    }
  }, []);

  const requireAuth = useCallback(() => {
    if (data.meta.pinProtectionEnabled && !data.meta.authorized) {
      setShowPinModal(true);
      return false;
    }
    return true;
  }, [data.meta.authorized, data.meta.pinProtectionEnabled]);

  async function handleRunCheck() {
    if (!requireAuth()) return;
    setChecking(true);
    setToast(null);
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dispatchGithub: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        setToast(json.error || "Ошибка проверки");
        return;
      }
      const s = json.summary;
      setToast(
        `Проверено ${s.checkedCount} поз.: успешно ${s.okCount}, ручная проверка ${s.manualRequiredCount}, уведомлений ${s.alertsTriggered}${
          json.githubDispatched ? " (+ запущен GitHub Actions)" : ""
        }`
      );
      await refreshState();
    } finally {
      setChecking(false);
    }
  }

  async function handleCurrencyChange(currency: DisplayCurrency) {
    setData((prev) => ({
      ...prev,
      state: {
        ...prev.state,
        settings: {
          ...prev.state.settings,
          displayCurrency: currency,
        },
      },
    }));
    if (!data.meta.pinProtectionEnabled || data.meta.authorized) {
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayCurrency: currency }),
      }).catch(() => {});
    }
  }

  async function handleDeleteCustomListing(id: string) {
    if (!requireAuth()) return;
    await fetch(`/api/listings?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await refreshState();
  }

  const tripInfo = useMemo(
    () => getDubaiTripStatus(data.state.settings),
    [data.state.settings]
  );

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.state.listings
      .filter((l) => {
        if (modelFilter !== "all" && l.modelId !== modelFilter) return false;
        if (versionFilter !== "all" && l.versionType !== versionFilter) return false;
        if (stockFilter === "in_stock" && !l.inStockOnline && !l.pickupAvailable)
          return false;
        if (stockFilter === "pickup" && !l.pickupAvailable) return false;
        if (q) {
          const retailer = data.catalog.retailers.find((r) => r.id === l.retailerId);
          const hay = `${l.title} ${retailer?.name ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aAvail = a.pickupAvailable ? 2 : a.inStockOnline ? 1 : 0;
        const bAvail = b.pickupAvailable ? 2 : b.inStockOnline ? 1 : 0;
        if (aAvail !== bAvail) return bAvail - aAvail;
        return (a.priceAed ?? 99999) - (b.priceAed ?? 99999);
      });
  }, [
    data.catalog.retailers,
    data.state.listings,
    modelFilter,
    searchQuery,
    stockFilter,
    versionFilter,
  ]);

  const bestDeals = useMemo(() => {
    const priced = data.state.listings.filter(
      (l) => l.priceAed !== null && (l.inStockOnline || l.pickupAvailable)
    );
    const cheapestOverall = [...priced].sort(
      (a, b) => (a.priceAed ?? 99999) - (b.priceAed ?? 99999)
    )[0];
    const cheapestOfficial = [...priced]
      .filter((l) => l.versionType === "uae_official")
      .sort((a, b) => (a.priceAed ?? 99999) - (b.priceAed ?? 99999))[0];
    return { cheapestOverall, cheapestOfficial };
  }, [data.state.listings]);

  const { settings, purchases } = data.state;

  return (
    <div className="min-h-screen pb-24 md:pb-10">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070b14]/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#0070d1] to-sky-500 font-bold text-white shadow-lg shadow-sky-900/40">
                PS5
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-bold text-white sm:text-lg">
                    Dubai PS5 Tracker
                  </h1>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      data.meta.postgresConfigured
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {data.meta.postgresConfigured ? "Cloud DB" : "Локальный режим"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1 text-sky-300">
                    <Clock className="h-3 w-3" />
                    Дубай: {tripInfo.dubaiTimeFormatted}
                  </span>
                  <span>•</span>
                  <span>{tripInfo.tripStatusLabel}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5 text-xs">
                {(["USD", "RUB", "EUR"] as DisplayCurrency[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => handleCurrencyChange(cur)}
                    className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                      settings.displayCurrency === cur
                        ? "bg-[#0070d1] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>

              {data.meta.pinProtectionEnabled && (
                <button
                  type="button"
                  onClick={() => setShowPinModal(true)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                    data.meta.authorized
                      ? "border-emerald-700/60 bg-emerald-950/30 text-emerald-300"
                      : "border-amber-600/50 bg-amber-950/30 text-amber-300"
                  }`}
                >
                  {data.meta.authorized ? (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      <span>Доступ открыт</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Войти по PIN</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                disabled={checking}
                onClick={handleRunCheck}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#0070d1] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`}
                />
                <span>{checking ? "Проверяем..." : "Проверить сейчас"}</span>
              </button>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="mt-3 hidden gap-2 md:flex">
            {(
              [
                { id: "monitor", label: "Мониторинг цен", icon: Store },
                { id: "malls", label: "Моллы Дубая", icon: MapPin },
                { id: "alerts", label: "Уведомления", icon: Bell },
                {
                  id: "purchases",
                  label: `Покупки (${purchases.length}/${settings.targetCount})`,
                  icon: ShoppingBag,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-slate-800 text-white ring-1 ring-slate-700"
                      : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-4 w-4 text-sky-400" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-4 space-y-4">
        {toast && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-950/50 px-4 py-2.5 text-xs text-sky-100">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-sky-300 hover:text-white"
            >
              Скрыть
            </button>
          </div>
        )}

        {activeTab === "monitor" && (
          <div className="space-y-4">
            {/* Best Deals Summary */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-950/35 to-slate-900 p-4">
                <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                  <Sparkles className="h-4 w-4" />
                  <span>Лучшая цена в наличии (UAE Official)</span>
                </div>
                {bestDeals.cheapestOfficial ? (
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <div>
                      <div className="text-lg font-bold text-white">
                        {formatAed(bestDeals.cheapestOfficial.priceAed)}
                      </div>
                      <div className="text-xs text-slate-300">
                        {
                          data.catalog.retailers.find(
                            (r) => r.id === bestDeals.cheapestOfficial?.retailerId
                          )?.name
                        }{" "}
                        •{" "}
                        {
                          data.catalog.models.find(
                            (m) => m.id === bestDeals.cheapestOfficial?.modelId
                          )?.shortName
                        }
                      </div>
                    </div>
                    <a
                      href={bestDeals.cheapestOfficial.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                    >
                      Открыть
                    </a>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">
                    Нажмите «Проверить сейчас» или внесите найденную цену вручную.
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-950/25 to-slate-900 p-4">
                <div className="flex items-center justify-between text-xs font-medium text-amber-300">
                  <span>Прогресс закупки: {purchases.length} / {settings.targetCount}</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("purchases")}
                    className="underline hover:text-amber-200"
                  >
                    Открыть трекер
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-300">
                  Совет для Дубая: при оплате на кассе Jumbo, Sharaf DG, Emax и
                  Virgin показывайте загранпаспорт и просите оформить{" "}
                  <strong>Planet Tax Free</strong> (экономия ~4.25% чистыми при
                  вылете в аэропорту DXB).
                </p>
              </div>
            </div>

            {/* Filters Bar */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setModelFilter("all")}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                      modelFilter === "all"
                        ? "bg-[#0070d1] text-white"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    Все модели
                  </button>
                  {data.catalog.models.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModelFilter(m.id)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                        modelFilter === m.id
                          ? "bg-[#0070d1] text-white"
                          : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {m.shortName}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (requireAuth()) setShowAddModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-950/40 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-900/50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Добавить ссылку</span>
                </button>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск по магазину или названию..."
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />

                <select
                  value={versionFilter}
                  onChange={(e) =>
                    setVersionFilter(e.target.value as VersionType | "all")
                  }
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="all">Все версии (UAE + Импорт)</option>
                  <option value="uae_official">Только официальная UAE/GCC</option>
                  <option value="international">Только International / Импорт</option>
                </select>

                <select
                  value={stockFilter}
                  onChange={(e) =>
                    setStockFilter(
                      e.target.value as "all" | "in_stock" | "pickup"
                    )
                  }
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="all">Любое наличие</option>
                  <option value="in_stock">Только в наличии</option>
                  <option value="pickup">Только самовывоз в ТЦ Дубая</option>
                </select>
              </div>
            </div>

            {/* Listings Grid */}
            <div className="grid gap-3 md:grid-cols-2">
              {filteredListings.map((listing) => {
                const retailer = data.catalog.retailers.find(
                  (r) => r.id === listing.retailerId
                );
                const model = data.catalog.models.find(
                  (m) => m.id === listing.modelId
                );
                const vInfo = getVersionLabel(listing.versionType);
                const taxInfo = calculateNetAfterVat(
                  listing.priceAed,
                  listing.vatRefundEligible,
                  settings.vatRefundRate
                );
                const availableNow =
                  listing.inStockOnline || listing.pickupAvailable;

                return (
                  <div
                    key={listing.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                      availableNow
                        ? "border-emerald-500/35 bg-slate-900/95"
                        : "border-slate-800 bg-slate-900/70"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-lg bg-slate-800 px-2 py-0.5 text-xs font-semibold text-white">
                            {retailer?.name ?? listing.retailerId}
                          </span>
                          <span className="rounded-lg bg-sky-500/15 px-2 py-0.5 text-xs text-sky-300">
                            {model?.shortName ?? listing.modelId}
                          </span>
                          <span
                            className={`rounded-lg px-2 py-0.5 text-[11px] font-medium ${
                              vInfo.badgeTone === "official"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : vInfo.badgeTone === "intl"
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {vInfo.shortLabel}
                          </span>
                        </div>

                        {listing.isCustom && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomListing(listing.id)}
                            aria-label="Удалить карточку"
                            className="rounded-lg p-1 text-slate-500 hover:bg-rose-950/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <h3 className="mt-2 text-sm font-medium text-slate-100 leading-snug">
                        {listing.title}
                      </h3>

                      {/* Price & Tax Free Row */}
                      <div className="mt-3 flex flex-wrap items-end justify-between gap-2 rounded-xl bg-slate-950/70 p-3">
                        <div>
                          <div className="text-xl font-bold text-white">
                            {formatAed(listing.priceAed)}
                          </div>
                          <div className="text-xs text-slate-400">
                            {formatConverted(
                              listing.priceAed,
                              settings.displayCurrency,
                              settings.ratesPerAed
                            )}
                            {listing.vatRefundEligible &&
                              taxInfo.netPriceAed !== null && (
                                <span className="ml-2 text-emerald-300">
                                  • ~{formatAed(taxInfo.netPriceAed)} после Tax Free
                                </span>
                              )}
                          </div>
                        </div>

                        <div className="text-right">
                          {listing.pickupAvailable ? (
                            <span className="inline-flex rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                              Самовывоз в ТЦ
                            </span>
                          ) : listing.inStockOnline ? (
                            <span className="inline-flex rounded-full bg-sky-500/20 px-2.5 py-1 text-xs font-semibold text-sky-300">
                              В наличии онлайн
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-400">
                              {listing.checkStatus === "pending"
                                ? "Не проверялось"
                                : listing.checkStatus === "manual_required"
                                  ? "Ручная проверка"
                                  : "Нет в наличии"}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Malls chips */}
                      {listing.pickupMalls.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {listing.pickupMalls.map((mallId) => {
                            const mall = data.catalog.malls.find(
                              (m) => m.id === mallId
                            );
                            return (
                              <span
                                key={mallId}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-950/50 px-2 py-0.5 text-[11px] text-emerald-200 ring-1 ring-emerald-500/30"
                              >
                                <MapPin className="h-3 w-3" />
                                {mall?.name ?? mallId}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {/* Status & Freshness */}
                      <div className="mt-2.5 flex items-start justify-between gap-2 text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          {listing.checkStatus === "manual_required" ||
                          listing.checkStatus === "error" ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          ) : null}
                          <span>{listing.statusMessage || "Готово к проверке"}</span>
                        </span>
                        <span className="shrink-0">
                          {formatRelativeTime(listing.lastCheckedAt)}
                        </span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-800/80 pt-3">
                      <a
                        href={listing.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                      >
                        <span>На сайт</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          if (requireAuth()) setEditingListing(listing);
                        }}
                        className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Обновить</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryListing(listing)}
                        aria-label="История цен"
                        className="inline-flex min-h-[36px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === "malls" && <MallsTab data={data} />}

        {activeTab === "alerts" && (
          <AlertsTab
            data={data}
            onRefresh={refreshState}
            onRequireAuth={requireAuth}
          />
        )}

        {activeTab === "purchases" && (
          <TripTrackerTab
            data={data}
            onRefresh={refreshState}
            onRequireAuth={requireAuth}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation (iPhone-friendly) */}
      <nav className="safe-pb fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-800 bg-[#070b14]/95 px-2 pt-2 backdrop-blur-md md:hidden">
        {(
          [
            { id: "monitor", label: "Цены", icon: Store },
            { id: "malls", label: "Моллы", icon: MapPin },
            { id: "alerts", label: "Алерты", icon: Bell },
            {
              id: "purchases",
              label: `${purchases.length}/${settings.targetCount}`,
              icon: ShoppingBag,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium ${
                active ? "text-sky-400" : "text-slate-400"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {showAddModal && (
        <AddListingModal
          data={data}
          onClose={() => setShowAddModal(false)}
          onSaved={refreshState}
        />
      )}
      {editingListing && (
        <ManualUpdateModal
          listing={editingListing}
          data={data}
          onClose={() => setEditingListing(null)}
          onSaved={refreshState}
        />
      )}
      {historyListing && (
        <HistoryModal
          listing={historyListing}
          snapshots={data.state.snapshots}
          onClose={() => setHistoryListing(null)}
        />
      )}
      {showPinModal && (
        <PinModal
          onClose={() => setShowPinModal(false)}
          onUnlocked={refreshState}
        />
      )}
    </div>
  );
}
