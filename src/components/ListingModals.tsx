"use client";

import { useState } from "react";
import { Lock, X } from "lucide-react";
import { formatAed, formatRelativeTime } from "@/lib/format";
import { Listing, PriceSnapshot, PS5ModelId, VersionType } from "@/lib/types";
import { StateApiResponse } from "./types-client";

interface AddListingModalProps {
  data: StateApiResponse;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function AddListingModal({ data, onClose, onSaved }: AddListingModalProps) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [retailerId, setRetailerId] = useState("jumbo");
  const [modelId, setModelId] = useState<PS5ModelId>("ps5-slim-disc");
  const [versionType, setVersionType] = useState<VersionType>("uae_official");
  const [priceAed, setPriceAed] = useState("");
  const [inStockOnline, setInStockOnline] = useState(false);
  const [pickupAvailable, setPickupAvailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          url,
          retailerId,
          modelId,
          versionType,
          priceAed: priceAed ? Number(priceAed) : null,
          inStockOnline,
          pickupAvailable,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Ошибка сохранения");
        return;
      }
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">
            Добавить карточку товара или офлайн-цену
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {error && (
            <div className="rounded-xl bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Название (например: PS5 Pro 2TB — Sharaf DG)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />

          <input
            type="url"
            required={retailerId !== "offline"}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://... (прямая ссылка на товар)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />

          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={retailerId}
              onChange={(e) => setRetailerId(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {data.catalog.retailers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>

            <select
              value={modelId}
              onChange={(e) => setModelId(e.target.value as PS5ModelId)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {data.catalog.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.shortName}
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
              <option value="unknown">Неизвестно</option>
            </select>

            <input
              type="number"
              min={500}
              value={priceAed}
              onChange={(e) => setPriceAed(e.target.value)}
              placeholder="Цена AED (необяз.)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="flex gap-4 text-xs text-slate-200">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnline}
                onChange={(e) => setInStockOnline(e.target.checked)}
                className="rounded accent-sky-500"
              />
              <span>В наличии онлайн</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={pickupAvailable}
                onChange={(e) => setPickupAvailable(e.target.checked)}
                className="rounded accent-emerald-500"
              />
              <span>Есть самовывоз</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {saving ? "Сохранение..." : "Сохранить"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ManualUpdateModalProps {
  listing: Listing;
  data: StateApiResponse;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function ManualUpdateModal({
  listing,
  data,
  onClose,
  onSaved,
}: ManualUpdateModalProps) {
  const [priceAed, setPriceAed] = useState(
    listing.priceAed !== null ? String(listing.priceAed) : ""
  );
  const [inStockOnline, setInStockOnline] = useState(listing.inStockOnline);
  const [pickupAvailable, setPickupAvailable] = useState(listing.pickupAvailable);
  const [pickupMalls, setPickupMalls] = useState<string[]>(listing.pickupMalls);
  const [versionType, setVersionType] = useState<VersionType>(listing.versionType);
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/listings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: listing.id,
          priceAed: priceAed ? Number(priceAed) : null,
          inStockOnline,
          pickupAvailable,
          pickupMalls,
          versionType,
        }),
      });
      if (res.ok) {
        await onSaved();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">
            Ручное обновление с места / сайта
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-xs text-slate-400">{listing.title}</p>

        <form onSubmit={handleSave} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Цена (AED)</label>
              <input
                type="number"
                min={500}
                value={priceAed}
                onChange={(e) => setPriceAed(e.target.value)}
                placeholder="Например 1999"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Версия</label>
              <select
                value={versionType}
                onChange={(e) => setVersionType(e.target.value as VersionType)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="uae_official">UAE / GCC Официальная</option>
                <option value="international">International / Импорт</option>
                <option value="unknown">Неизвестно</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-slate-200">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnline}
                onChange={(e) => setInStockOnline(e.target.checked)}
                className="rounded accent-sky-500"
              />
              <span>В наличии онлайн</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={pickupAvailable}
                onChange={(e) => setPickupAvailable(e.target.checked)}
                className="rounded accent-emerald-500"
              />
              <span>Самовывоз в ТЦ</span>
            </label>
          </div>

          <div>
            <div className="mb-1.5 text-xs text-slate-400">
              В каких моллах подтверждено наличие:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {data.catalog.malls.map((mall) => {
                const selected = pickupMalls.includes(mall.id);
                return (
                  <button
                    key={mall.id}
                    type="button"
                    onClick={() => {
                      const next = selected
                        ? pickupMalls.filter((id) => id !== mall.id)
                        : [...pickupMalls, mall.id];
                      setPickupMalls(next);
                      if (next.length > 0) setPickupAvailable(true);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs ${
                      selected
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {mall.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {saving ? "Сохранение..." : "Обновить"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface HistoryModalProps {
  listing: Listing;
  snapshots: PriceSnapshot[];
  onClose: () => void;
}

export function HistoryModal({ listing, snapshots, onClose }: HistoryModalProps) {
  const list = snapshots
    .filter((s) => s.listingId === listing.id)
    .slice(0, 20);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">История проверок</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-400">{listing.title}</p>

        <div className="mt-4 max-h-72 space-y-1.5 overflow-y-auto">
          {list.length === 0 ? (
            <div className="rounded-xl bg-slate-950/60 p-4 text-center text-xs text-slate-400">
              Пока нет снимков цены. Нажмите «Проверить сейчас» или запустите воркер.
            </div>
          ) : (
            list.map((snap) => (
              <div
                key={snap.id}
                className="flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2 text-xs"
              >
                <span className="text-slate-400">
                  {formatRelativeTime(snap.checkedAt)}
                </span>
                <span className="font-medium text-white">
                  {formatAed(snap.priceAed)}
                </span>
                <span
                  className={
                    snap.pickupAvailable || snap.inStockOnline
                      ? "text-emerald-300"
                      : "text-slate-500"
                  }
                >
                  {snap.pickupAvailable
                    ? "Самовывоз"
                    : snap.inStockOnline
                      ? "Онлайн"
                      : "Нет"}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface PinModalProps {
  onClose: () => void;
  onUnlocked: () => Promise<void>;
}

export function PinModal({ onClose, onUnlocked }: PinModalProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!res.ok) {
        setError("Неверный PIN-код");
        return;
      }
      await onUnlocked();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-semibold text-white">
            <Lock className="h-4 w-4 text-amber-400" />
            <span>Введите PIN-код доступа</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleUnlock} className="mt-4 space-y-3">
          {error && (
            <div className="rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="PIN-код"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
          >
            {loading ? "Проверка..." : "Разблокировать"}
          </button>
        </form>
      </div>
    </div>
  );
}
