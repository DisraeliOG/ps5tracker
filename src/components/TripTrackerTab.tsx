"use client";

import { useState } from "react";
import { Calculator, CheckCircle2, Plus, Receipt, Trash2 } from "lucide-react";
import {
  calculateNetAfterVat,
  formatAed,
  formatConverted,
  getVersionLabel,
} from "@/lib/format";
import { DisplayCurrency, PS5ModelId, VersionType } from "@/lib/types";
import { StateApiResponse } from "./types-client";

interface TripTrackerTabProps {
  data: StateApiResponse;
  onRefresh: () => Promise<void>;
  onRequireAuth: () => boolean;
}

export function TripTrackerTab({
  data,
  onRefresh,
  onRequireAuth,
}: TripTrackerTabProps) {
  const { settings, purchases } = data.state;
  const { models, retailers, malls } = data.catalog;

  // Add purchase form
  const [modelId, setModelId] = useState<PS5ModelId>("ps5-slim-disc");
  const [retailerId, setRetailerId] = useState("jumbo");
  const [mallId, setMallId] = useState("dubai-mall");
  const [priceAed, setPriceAed] = useState("1999");
  const [vatRefundedAed, setVatRefundedAed] = useState("85");
  const [versionType, setVersionType] = useState<VersionType>("uae_official");
  const [notes, setNotes] = useState("");
  const [savingPurchase, setSavingPurchase] = useState(false);

  // VAT calculator
  const [calcPrice, setCalcPrice] = useState("1999");
  const [calcVatEligible, setCalcVatEligible] = useState(true);

  // Rates editor
  const [usdRate, setUsdRate] = useState(String(settings.ratesPerAed.USD));
  const [rubRate, setRubRate] = useState(String(settings.ratesPerAed.RUB));
  const [eurRate, setEurRate] = useState(String(settings.ratesPerAed.EUR));
  const [targetCount, setTargetCount] = useState(String(settings.targetCount));
  const [savingSettings, setSavingSettings] = useState(false);

  const totalSpentAed = purchases.reduce((sum, p) => sum + p.priceAed, 0);
  const totalRefundAed = purchases.reduce((sum, p) => sum + p.vatRefundedAed, 0);
  const netSpentAed = Math.max(0, totalSpentAed - totalRefundAed);
  const progressPct = Math.min(
    100,
    Math.round((purchases.length / Math.max(1, settings.targetCount)) * 100)
  );

  const calcNumeric = Number(calcPrice) > 0 ? Number(calcPrice) : null;
  const calcRes = calculateNetAfterVat(
    calcNumeric,
    calcVatEligible,
    settings.vatRefundRate
  );

  async function handleAddPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!onRequireAuth()) return;
    setSavingPurchase(true);
    try {
      const res = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modelId,
          retailerId,
          mallId: mallId || null,
          priceAed: Number(priceAed),
          vatRefundedAed: Number(vatRefundedAed || 0),
          versionType,
          notes,
        }),
      });
      if (res.ok) {
        setNotes("");
        await onRefresh();
      }
    } finally {
      setSavingPurchase(false);
    }
  }

  async function handleDeletePurchase(id: string) {
    if (!onRequireAuth()) return;
    await fetch(`/api/purchases?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!onRequireAuth()) return;
    setSavingSettings(true);
    try {
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetCount: Math.max(1, Math.min(10, Number(targetCount) || 3)),
          ratesPerAed: {
            USD: Number(usdRate) || 0.2723,
            RUB: Number(rubRate) || 27.2,
            EUR: Number(eurRate) || 0.258,
          },
        }),
      });
      await onRefresh();
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Progress Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">
              Цель поездки (10–17 дек): {purchases.length} / {settings.targetCount} консолей
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Фиксируйте покупки, чтобы считать реальный бюджет и возврат Tax Free при вылете из DXB.
            </p>
          </div>
          <span className="rounded-full bg-sky-500/15 px-3 py-1 text-sm font-semibold text-sky-300">
            {progressPct}%
          </span>
        </div>

        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-950/60 p-2.5">
            <div className="text-[11px] text-slate-400">Потрачено</div>
            <div className="mt-0.5 text-sm font-semibold text-white">
              {formatAed(totalSpentAed)}
            </div>
            <div className="text-[11px] text-slate-400">
              {formatConverted(
                totalSpentAed,
                settings.displayCurrency,
                settings.ratesPerAed
              )}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/60 p-2.5">
            <div className="text-[11px] text-slate-400">Возврат Tax Free</div>
            <div className="mt-0.5 text-sm font-semibold text-emerald-300">
              −{formatAed(totalRefundAed)}
            </div>
            <div className="text-[11px] text-slate-400">паспорт на кассе!</div>
          </div>
          <div className="rounded-xl bg-slate-950/60 p-2.5">
            <div className="text-[11px] text-slate-400">Итого нетто</div>
            <div className="mt-0.5 text-sm font-semibold text-amber-300">
              {formatAed(netSpentAed)}
            </div>
            <div className="text-[11px] text-slate-400">
              {formatConverted(
                netSpentAed,
                settings.displayCurrency,
                settings.ratesPerAed
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add Purchase + VAT Calculator */}
      <div className="grid gap-4 lg:grid-cols-2">
        <form
          onSubmit={handleAddPurchase}
          className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3"
        >
          <h3 className="flex items-center gap-2 text-base font-semibold text-white">
            <Receipt className="h-4 w-4 text-emerald-400" />
            <span>Записать покупку PS5</span>
          </h3>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <select
              value={modelId}
              onChange={(e) => setModelId(e.target.value as PS5ModelId)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.shortName}
                </option>
              ))}
            </select>

            <select
              value={retailerId}
              onChange={(e) => setRetailerId(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {retailers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>

            <select
              value={mallId}
              onChange={(e) => setMallId(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">Без привязки к моллу</option>
              {malls.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>

            <select
              value={versionType}
              onChange={(e) => setVersionType(e.target.value as VersionType)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="uae_official">UAE / GCC Официальная</option>
              <option value="international">International / Импорт</option>
            </select>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Цена по чеку (AED)
              </label>
              <input
                type="number"
                required
                min={500}
                value={priceAed}
                onChange={(e) => {
                  setPriceAed(e.target.value);
                  const val = Number(e.target.value);
                  if (val > 0) {
                    setVatRefundedAed(String(Math.round(val * settings.vatRefundRate)));
                  }
                }}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Ожидаемый Tax Free (AED)
              </label>
              <input
                type="number"
                min={0}
                value={vatRefundedAed}
                onChange={(e) => setVatRefundedAed(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Заметка (номер чека / Planet Tax Free тег)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />

          <button
            type="submit"
            disabled={savingPurchase}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>Добавить в покупки</span>
          </button>
        </form>

        {/* VAT Calculator & Rates */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <Calculator className="h-4 w-4 text-amber-400" />
              <span>Калькулятор выгоды и Tax Free</span>
            </h3>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="number"
                value={calcPrice}
                onChange={(e) => setCalcPrice(e.target.value)}
                placeholder="Цена на ценнике AED"
                className="w-40 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={calcVatEligible}
                  onChange={(e) => setCalcVatEligible(e.target.checked)}
                  className="rounded accent-amber-400"
                />
                <span>Есть Planet Tax Free (~4.25% чистыми)</span>
              </label>
            </div>

            {calcRes.netPriceAed !== null && (
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-950/70 p-3 text-xs">
                <div>
                  <div className="text-slate-400">Возврат на вылете</div>
                  <div className="mt-0.5 text-sm font-semibold text-emerald-300">
                    ~{formatAed(calcRes.estimatedRefundAed)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Итого в AED</div>
                  <div className="mt-0.5 text-sm font-semibold text-white">
                    {formatAed(calcRes.netPriceAed)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">В валютах</div>
                  <div className="mt-0.5 text-slate-200">
                    {(["USD", "RUB", "EUR"] as DisplayCurrency[]).map((cur) => (
                      <div key={cur}>
                        {formatConverted(calcRes.netPriceAed, cur, settings.ratesPerAed)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={handleSaveSettings}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3"
          >
            <h3 className="text-sm font-semibold text-white">
              Курсы валют (за 1 AED) и цель
            </h3>
            <div className="grid grid-cols-4 gap-2 text-xs">
              <div>
                <label className="mb-1 block text-slate-400">USD</label>
                <input
                  type="number"
                  step="0.0001"
                  value={usdRate}
                  onChange={(e) => setUsdRate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">RUB</label>
                <input
                  type="number"
                  step="0.1"
                  value={rubRate}
                  onChange={(e) => setRubRate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">EUR</label>
                <input
                  type="number"
                  step="0.0001"
                  value={eurRate}
                  onChange={(e) => setEurRate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Цель (шт.)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={targetCount}
                  onChange={(e) => setTargetCount(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
            >
              Сохранить настройки
            </button>
          </form>
        </div>
      </div>

      {/* Purchases List */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
        <h3 className="text-base font-semibold text-white">
          Купленные консоли ({purchases.length})
        </h3>
        {purchases.length === 0 ? (
          <p className="text-sm text-slate-400">
            Пока покупок нет. Когда купите первую консоль в Дубае, зафиксируйте её здесь.
          </p>
        ) : (
          <div className="space-y-2">
            {purchases.map((p) => {
              const model = models.find((m) => m.id === p.modelId);
              const retailer = retailers.find((r) => r.id === p.retailerId);
              const mall = malls.find((m) => m.id === p.mallId);
              const vInfo = getVersionLabel(p.versionType);
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span>{model?.shortName ?? p.modelId}</span>
                      <span className="text-xs text-slate-400">
                        ({vInfo.shortLabel})
                      </span>
                    </div>
                    <div className="text-xs text-slate-400">
                      {retailer?.name ?? p.retailerId}
                      {mall ? ` • ${mall.name}` : ""}
                      {p.notes ? ` • ${p.notes}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-sm font-semibold text-white">
                        {formatAed(p.priceAed)}
                      </div>
                      {p.vatRefundedAed > 0 && (
                        <div className="text-[11px] text-emerald-300">
                          Tax Free −{formatAed(p.vatRefundedAed)}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePurchase(p.id)}
                      className="rounded-lg border border-rose-900/40 bg-rose-950/30 p-1.5 text-rose-300 hover:bg-rose-900/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
