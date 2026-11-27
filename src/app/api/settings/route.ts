import { NextRequest, NextResponse } from "next/server";
import { isRequestAuthorized } from "@/lib/auth";
import { updateSettings } from "@/lib/storage";
import { AppSettings } from "@/lib/types";

export async function PATCH(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<AppSettings>;
  const settings = await updateSettings(body);
  return NextResponse.json({ ok: true, settings });
}
