import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isRequestAuthorized } from "@/lib/auth";
import { RETAILERS } from "@/lib/seed";
import { mutateTrackerState } from "@/lib/storage";
import { Listing, PS5ModelId, VersionType } from "@/lib/types";

export async function POST(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<Listing> & {
    url?: string;
    title?: string;
  };

  const url = String(body.url ?? "").trim();
  const title = String(body.title ?? "").trim();
  if (!title || (!url && body.retailerId !== "offline")) {
    return NextResponse.json(
      { error: "Укажите название и ссылку на товар" },
      { status: 400 }
    );
  }

  const retailerId = String(body.retailerId ?? "jumbo");
  const retailer = RETAILERS.find((r) => r.id === retailerId) ?? RETAILERS[0];
  const modelId = (body.modelId ?? "ps5-slim-disc") as PS5ModelId;
  const versionType = (body.versionType ?? retailer.defaultVersionType) as VersionType;
  const priceAed =
    body.priceAed !== undefined && body.priceAed !== null && Number(body.priceAed) > 0
      ? Math.round(Number(body.priceAed))
      : null;

  const newListing: Listing = {
    id: `custom-${crypto.randomUUID().slice(0, 8)}`,
    retailerId: retailer.id,
    modelId,
    title,
    url: url || retailer.baseUrl,
    searchUrl: url || retailer.baseUrl,
    versionType,
    priceAed,
    originalPriceAed: null,
    inStockOnline: Boolean(body.inStockOnline),
    pickupAvailable: Boolean(body.pickupAvailable),
    pickupMalls: Array.isArray(body.pickupMalls) ? body.pickupMalls : [],
    checkStatus: priceAed !== null ? "ok" : "pending",
    statusMessage:
      priceAed !== null ? "Добавлено вручную" : "Ожидает проверки",
    lastCheckedAt: priceAed !== null ? new Date().toISOString() : null,
    vatRefundEligible:
      body.vatRefundEligible !== undefined
        ? Boolean(body.vatRefundEligible)
        : retailer.vatRefundPartner,
    isCustom: true,
  };

  const listings = await mutateTrackerState((state) => {
    const nextListings = [newListing, ...state.listings];
    const snap =
      priceAed !== null
        ? [
            {
              id: crypto.randomUUID(),
              listingId: newListing.id,
              priceAed,
              inStockOnline: newListing.inStockOnline,
              pickupAvailable: newListing.pickupAvailable,
              checkedAt: new Date().toISOString(),
            },
          ]
        : [];
    return {
      state: { ...state, listings: nextListings },
      result: nextListings,
      newSnapshots: snap,
    };
  });

  return NextResponse.json({ ok: true, listing: newListing, listings });
}

export async function PATCH(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<Listing> & {
    id?: string;
  };
  if (!body.id) {
    return NextResponse.json({ error: "Missing listing id" }, { status: 400 });
  }

  const nowIso = new Date().toISOString();

  const updated = await mutateTrackerState((state) => {
    const idx = state.listings.findIndex((l) => l.id === body.id);
    if (idx === -1) {
      return { state, result: null };
    }

    const current = state.listings[idx];
    const nextPrice =
      body.priceAed === null
        ? null
        : body.priceAed !== undefined
          ? Math.round(Number(body.priceAed))
          : current.priceAed;

    const nextListing: Listing = {
      ...current,
      priceAed: nextPrice,
      inStockOnline:
        body.inStockOnline !== undefined
          ? Boolean(body.inStockOnline)
          : current.inStockOnline,
      pickupAvailable:
        body.pickupAvailable !== undefined
          ? Boolean(body.pickupAvailable)
          : current.pickupAvailable,
      pickupMalls: Array.isArray(body.pickupMalls)
        ? body.pickupMalls
        : current.pickupMalls,
      versionType: (body.versionType ?? current.versionType) as VersionType,
      checkStatus: "ok",
      statusMessage: "Обновлено вручную (полевые данные)",
      lastCheckedAt: nowIso,
    };

    const nextListings = [...state.listings];
    nextListings[idx] = nextListing;

    return {
      state: { ...state, listings: nextListings },
      result: nextListing,
      newSnapshots: [
        {
          id: crypto.randomUUID(),
          listingId: nextListing.id,
          priceAed: nextListing.priceAed,
          inStockOnline: nextListing.inStockOnline,
          pickupAvailable: nextListing.pickupAvailable,
          checkedAt: nowIso,
        },
      ],
    };
  });

  if (!updated) {
    return NextResponse.json({ error: "Listing not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, listing: updated });
}

export async function DELETE(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const listings = await mutateTrackerState((state) => {
    const nextListings = state.listings.filter((l) => !(l.id === id && l.isCustom));
    return {
      state: { ...state, listings: nextListings },
      result: nextListings,
    };
  });

  return NextResponse.json({ ok: true, listings });
}
