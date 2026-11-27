import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isRequestAuthorized } from "@/lib/auth";
import { deleteAlertRule, upsertAlertRule } from "@/lib/storage";
import { AlertRule, PS5ModelId } from "@/lib/types";

export async function POST(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<AlertRule>;
  const name = String(body.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "Укажите название правила" }, { status: 400 });
  }

  const rule: AlertRule = {
    id: body.id || `rule-${crypto.randomUUID().slice(0, 8)}`,
    name,
    modelId: (body.modelId ?? "all") as PS5ModelId | "all",
    maxPriceAed:
      body.maxPriceAed !== undefined && body.maxPriceAed !== null && Number(body.maxPriceAed) > 0
        ? Math.round(Number(body.maxPriceAed))
        : null,
    requirePickup: Boolean(body.requirePickup),
    uaeOfficialOnly: Boolean(body.uaeOfficialOnly),
    mallIds: Array.isArray(body.mallIds) ? body.mallIds : [],
    enabled: body.enabled !== undefined ? Boolean(body.enabled) : true,
    cooldownMinutes:
      body.cooldownMinutes && Number(body.cooldownMinutes) >= 5
        ? Math.round(Number(body.cooldownMinutes))
        : 60,
    lastTriggeredAt: body.lastTriggeredAt ?? null,
  };

  const rules = await upsertAlertRule(rule);
  return NextResponse.json({ ok: true, rules });
}

export async function DELETE(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const rules = await deleteAlertRule(id);
  return NextResponse.json({ ok: true, rules });
}
