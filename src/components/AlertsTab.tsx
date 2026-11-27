"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  BellRing,
  CheckCircle2,
  Plus,
  Send,
  Smartphone,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/format";
import { PS5ModelId } from "@/lib/types";
import { StateApiResponse } from "./types-client";

interface AlertsTabProps {
  data: StateApiResponse;
  onRefresh: () => Promise<void>;
  onRequireAuth: () => boolean;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function AlertsTab({ data, onRefresh, onRequireAuth }: AlertsTabProps) {
  const [pushSupported, setPushSupported] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [busyPush, setBusyPush] = useState(false);
  const [busyTest, setBusyTest] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New rule state
  const [ruleName, setRuleName] = useState("");
  const [ruleModel, setRuleModel] = useState<PS5ModelId | "all">("all");
  const [ruleMaxPrice, setRuleMaxPrice] = useState("");
  const [ruleRequirePickup, setRuleRequirePickup] = useState(true);
  const [ruleUaeOnly, setRuleUaeOnly] = useState(false);
  const [ruleMalls, setRuleMalls] = useState<string[]>([]);
  const [savingRule, setSavingRule] = useState(false);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setPushSupported(supported);

    const standalone =
      typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        Boolean((window.navigator as { standalone?: boolean }).standalone));
    setIsStandalone(standalone);

    if (supported) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setIsSubscribed(Boolean(sub)))
        .catch(() => {});
    }
  }, []);

  async function handleEnablePush() {
    if (!onRequireAuth()) return;
    if (!data.meta.vapidPublicKey) {
      setFeedback(
        "На сервере не заданы VAPID-ключи (NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY)."
      );
      return;
    }

    setBusyPush(true);
    setFeedback(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setFeedback("Доступ к уведомлениям отклонён в настройках браузера.");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const applicationServerKey = urlBase64ToUint8Array(data.meta.vapidPublicKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });

      const subJson = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subJson),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setFeedback(err.error || "Не удалось сохранить подписку.");
        return;
      }

      setIsSubscribed(true);
      setFeedback("Web Push успешно включён для этого устройства!");
      await onRefresh();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Ошибка при включении Web Push"
      );
    } finally {
      setBusyPush(false);
    }
  }

  async function handleTestNotification(channel: "telegram" | "webpush" | "both") {
    if (!onRequireAuth()) return;
    setBusyTest(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/notifications/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(json.error || "Ошибка отправки теста");
        return;
      }

      const parts: string[] = [];
      if (json.telegramResult) {
        parts.push(
          json.telegramResult.ok
            ? "Telegram: отправлено"
            : `Telegram: ${json.telegramResult.error}`
        );
      }
      if (json.webPushResult) {
        parts.push(
          `Web Push: доставлено ${json.webPushResult.sentCount}, ошибок ${json.webPushResult.failedCount}`
        );
      }
      setFeedback(parts.join(" | "));
      await onRefresh();
    } finally {
      setBusyTest(false);
    }
  }

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    if (!onRequireAuth()) return;
    if (!ruleName.trim()) return;

    setSavingRule(true);
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: ruleName.trim(),
          modelId: ruleModel,
          maxPriceAed: ruleMaxPrice ? Number(ruleMaxPrice) : null,
          requirePickup: ruleRequirePickup,
          uaeOfficialOnly: ruleUaeOnly,
          mallIds: ruleMalls,
          enabled: true,
          cooldownMinutes: 60,
        }),
      });
      if (res.ok) {
        setRuleName("");
        setRuleMaxPrice("");
        setRuleMalls([]);
        await onRefresh();
      }
    } finally {
      setSavingRule(false);
    }
  }

  async function handleToggleRule(ruleId: string) {
    if (!onRequireAuth()) return;
    const rule = data.state.alertRules.find((r) => r.id === ruleId);
    if (!rule) return;
    await fetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...rule, enabled: !rule.enabled }),
    });
    await onRefresh();
  }

  async function handleDeleteRule(ruleId: string) {
    if (!onRequireAuth()) return;
    await fetch(`/api/alerts?id=${encodeURIComponent(ruleId)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-950/40 px-4 py-3 text-sm text-sky-200">
          {feedback}
        </div>
      )}

      {/* Notification Channels */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Telegram Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-white">
                <Send className="h-4 w-4 text-sky-400" />
                <span>Telegram-бот (основной канал)</span>
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Самый надёжный канал для iPhone, Windows и Mac одновременно —
                срабатывает даже при закрытом браузере и в роуминге.
              </p>
            </div>
            {data.meta.telegramConfigured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Подключён
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Не настроен
              </span>
            )}
          </div>

          <div className="mt-3 rounded-xl bg-slate-950/60 p-3 text-xs text-slate-300 space-y-1">
            <div>Команды в боте (если подключён webhook):</div>
            <div>
              <code className="text-sky-300">/best</code> — лучшие предложения в наличии
            </div>
            <div>
              <code className="text-sky-300">/malls</code> — ссылки на карты моллов Дубая
            </div>
          </div>

          <button
            type="button"
            disabled={busyTest}
            onClick={() => handleTestNotification("telegram")}
            className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>Отправить тест в Telegram</span>
          </button>
        </div>

        {/* Web Push Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-white">
                <Smartphone className="h-4 w-4 text-amber-400" />
                <span>Web Push в браузере (PWA)</span>
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Работает на Windows, macOS и на iPhone (iOS 16.4+). Подписок в базе:{" "}
                <strong className="text-slate-200">
                  {data.state.pushSubscriptions.length}
                </strong>
              </p>
            </div>
            {isSubscribed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
                <BellRing className="h-3.5 w-3.5" />
                Активно
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
                Выключено
              </span>
            )}
          </div>

          {!isStandalone && (
            <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
              <strong>Для iPhone:</strong> нажмите в Safari кнопку{" "}
              <em>«Поделиться» → «На экран „Домой“»</em>, откройте приложение с
              иконки на рабочем столе и затем нажмите кнопку ниже.
            </div>
          )}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={!pushSupported || busyPush}
              onClick={handleEnablePush}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Bell className="h-4 w-4" />
              <span>{isSubscribed ? "Обновить подписку" : "Включить пуши"}</span>
            </button>
            <button
              type="button"
              disabled={busyTest || data.state.pushSubscriptions.length === 0}
              onClick={() => handleTestNotification("webpush")}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
            >
              Тест Push
            </button>
          </div>
        </div>
      </div>

      {/* Create Alert Rule */}
      <form
        onSubmit={handleCreateRule}
        className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3"
      >
        <h3 className="text-base font-semibold text-white">
          Новое правило уведомлений
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Например: PS5 Slim в MOE ≤ 1900 AED"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none sm:col-span-2"
            required
          />
          <input
            type="number"
            min={500}
            value={ruleMaxPrice}
            onChange={(e) => setRuleMaxPrice(e.target.value)}
            placeholder="Макс. цена AED (необяз.)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <select
            value={ruleModel}
            onChange={(e) => setRuleModel(e.target.value as PS5ModelId | "all")}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
          >
            <option value="all">Любая модель PS5</option>
            {data.catalog.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.shortName}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={ruleRequirePickup}
              onChange={(e) => setRuleRequirePickup(e.target.checked)}
              className="rounded accent-sky-500"
            />
            <span>Только с самовывозом в ТЦ</span>
          </label>

          <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={ruleUaeOnly}
              onChange={(e) => setRuleUaeOnly(e.target.checked)}
              className="rounded accent-sky-500"
            />
            <span>Только официальная UAE/GCC</span>
          </label>
        </div>

        <div>
          <div className="mb-1.5 text-xs text-slate-400">
            Фильтр по моллам (если не выбрано — срабатывает на любой):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {data.catalog.malls.map((mall) => {
              const selected = ruleMalls.includes(mall.id);
              return (
                <button
                  key={mall.id}
                  type="button"
                  onClick={() =>
                    setRuleMalls((prev) =>
                      selected
                        ? prev.filter((id) => id !== mall.id)
                        : [...prev, mall.id]
                    )
                  }
                  className={`rounded-lg px-2.5 py-1 text-xs transition ${
                    selected
                      ? "bg-sky-600 text-white"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {mall.name}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={savingRule}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          <span>Добавить правило</span>
        </button>
      </form>

      {/* Active Rules List */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <h3 className="text-base font-semibold text-white">
          Активные правила ({data.state.alertRules.length})
        </h3>
        <div className="space-y-2">
          {data.state.alertRules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-white">{rule.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] ${
                      rule.enabled
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {rule.enabled ? "Включено" : "Пауза"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-slate-400">
                  <span>
                    Модель:{" "}
                    {rule.modelId === "all"
                      ? "Любая"
                      : data.catalog.models.find((m) => m.id === rule.modelId)
                          ?.shortName}
                  </span>
                  {rule.maxPriceAed && <span>• до {rule.maxPriceAed} AED</span>}
                  {rule.requirePickup && <span>• Самовывоз в ТЦ</span>}
                  {rule.uaeOfficialOnly && <span>• UAE/GCC</span>}
                  {rule.lastTriggeredAt && (
                    <span>
                      • Последний алерт: {formatRelativeTime(rule.lastTriggeredAt)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleRule(rule.id)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                >
                  {rule.enabled ? "Отключить" : "Включить"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteRule(rule.id)}
                  aria-label="Удалить правило"
                  className="rounded-lg border border-rose-900/50 bg-rose-950/30 p-1.5 text-rose-300 hover:bg-rose-900/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Alert Logs */}
      {data.state.alertLogs.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
          <h3 className="text-sm font-semibold text-white">
            История отправленных уведомлений
          </h3>
          <div className="space-y-1.5">
            {data.state.alertLogs.slice(0, 10).map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-3 py-2 text-xs"
              >
                <span className="text-slate-200">{log.message}</span>
                <span className="shrink-0 text-slate-400">
                  {formatRelativeTime(log.sentAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
