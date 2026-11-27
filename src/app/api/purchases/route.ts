import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isRequestAuthorized } from "@/lib/auth";
import { addPurchase, deletePurchase } from "@/lib/storage";
import { PS5ModelId, PurchaseRecord, VersionType } from "@/lib/types";

export async function POST(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<PurchaseRecord>;
  const priceAed = Number(body.priceAed ?? 0);
  if (!Number.isFinite(priceAed) || priceAed <= 0) {
    return NextResponse.json({ error: "Укажите цену покупки в AED" }, { status: 400 });
  }

  const record: PurchaseRecord = {
    id: `buy-${crypto.randomUUID().slice(0, 8)}`,
    modelId: (body.modelId ?? "ps5-slim-disc") as PS5ModelId,
    retailerId: String(body.retailerId ?? "jumbo"),
    mallId: body.mallId ? String(body.mallId) : null,
    priceAed: Math.round(priceAed),
    vatRefundedAed: Math.max(0, Math.round(Number(body.vatRefundedAed ?? 0))),
    versionType: (body.versionType ?? "uae_official") as VersionType,
    notes: String(body.notes ?? "").trim(),
    purchasedAt: body.purchasedAt || new Date().toISOString(),
  };

  const purchases = await addPurchase(record);
  return NextResponse.json({ ok: true, purchases });
}

export async function DELETE(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const purchases = await deletePurchase(id);
  return NextResponse.json({ ok: true, purchases });
}
