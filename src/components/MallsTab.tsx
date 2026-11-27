"use client";

import { ExternalLink, MapPin, Navigation, Phone, Store, Train } from "lucide-react";
import { formatAed } from "@/lib/format";
import { StateApiResponse } from "./types-client";

interface MallsTabProps {
  data: StateApiResponse;
}

export function MallsTab({ data }: MallsTabProps) {
  const { malls, retailers, models } = data.catalog;
  const { listings } = data.state;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <h2 className="text-base font-semibold text-white">
          Моллы Дубая и точки самовывоза
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          В крупных сетях обычно лимит 1 консоль на чек — используйте разные моллы или
          разные сети (Jumbo, Sharaf DG, Emax, Virgin, Carrefour), чтобы забрать 2–3
          консоли за одну поездку.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {malls.map((mall) => {
          const mallRetailers = retailers.filter((r) => r.mallIds.includes(mall.id));
          const inStockHere = listings.filter(
            (l) => l.pickupAvailable && l.pickupMalls.includes(mall.id)
          );

          return (
            <div
              key={mall.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      {mall.name}
                    </h3>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                      <MapPin className="h-3.5 w-3.5 text-amber-400" />
                      <span>{mall.area}</span>
                    </div>
                  </div>

                  {inStockHere.length > 0 ? (
                    <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                      В наличии ({inStockHere.length})
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-400">
                      Нет данных о самовывозе
                    </span>
                  )}
                </div>

                <div className="mt-2.5 flex items-center gap-1.5 text-xs text-sky-300/90">
                  <Train className="h-3.5 w-3.5 shrink-0" />
                  <span>{mall.metroInfo}</span>
                </div>

                {mall.notes && (
                  <p className="mt-2 text-xs text-slate-400">{mall.notes}</p>
                )}

                {inStockHere.length > 0 && (
                  <div className="mt-3 space-y-1.5 rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-2.5">
                    <div className="text-xs font-medium text-emerald-300">
                      Подтверждено в этом молле:
                    </div>
                    {inStockHere.map((l) => {
                      const model = models.find((m) => m.id === l.modelId);
                      const ret = retailers.find((r) => r.id === l.retailerId);
                      return (
                        <a
                          key={l.id}
                          href={l.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between text-xs text-slate-200 hover:text-white"
                        >
                          <span>
                            {ret?.name} — {model?.shortName}
                          </span>
                          <span className="font-semibold text-emerald-300">
                            {formatAed(l.priceAed)}
                          </span>
                        </a>
                      );
                    })}
                  </div>
                )}

                <div className="mt-3">
                  <div className="mb-1.5 flex items-center gap-1 text-xs text-slate-400">
                    <Store className="h-3.5 w-3.5" />
                    <span>Сети и магазины здесь:</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {mallRetailers.map((r) => (
                      <a
                        key={r.id}
                        href={r.baseUrl}
                        target="_blank"
                        rel="noreferrer"
                        title={r.purchaseLimitNote}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2 py-1 text-xs text-slate-200 hover:border-sky-500/50 hover:text-white"
                      >
                        <span>{r.name}</span>
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                    ))}
                  </div>
                  {(() => {
                    const mallPhones = mallRetailers.flatMap((r) =>
                      (r.branchPhones ?? []).filter((bp) => bp.mallId === mall.id)
                    );
                    if (mallPhones.length === 0) return null;
                    return (
                      <div className="mt-2.5 space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                        <div className="text-[11px] font-medium text-slate-300">
                          Позвонить в филиал (уточнить наличие на полке):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {mallPhones.map((bp) => (
                            <a
                              key={`${bp.label}-${bp.phone}`}
                              href={`tel:${bp.phone}`}
                              title={bp.locationNote}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 ring-1 ring-sky-500/30 hover:bg-sky-500/25"
                            >
                              <Phone className="h-3 w-3 text-sky-400" />
                              <span>{bp.label}</span>
                              {bp.locationNote && (
                                <span className="text-slate-400">
                                  ({bp.locationNote})
                                </span>
                              )}
                            </a>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-800 pt-3">
                <a
                  href={mall.googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  <Navigation className="h-3.5 w-3.5 text-sky-400" />
                  <span>Google Maps</span>
                </a>
                <a
                  href={mall.appleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  <MapPin className="h-3.5 w-3.5 text-amber-400" />
                  <span>Apple Maps</span>
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
