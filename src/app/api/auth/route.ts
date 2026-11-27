import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  createAuthCookieValue,
  isPinProtectionEnabled,
  verifyPinValue,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (!isPinProtectionEnabled()) {
    return NextResponse.json({ ok: true, authorized: true });
  }

  const body = (await req.json().catch(() => ({}))) as { pin?: string };
  const pin = String(body.pin ?? "").trim();

  if (!verifyPinValue(pin)) {
    return NextResponse.json(
      { ok: false, error: "Неверный PIN-код" },
      { status: 401 }
    );
  }

  const token = createAuthCookieValue();
  const res = NextResponse.json({ ok: true, authorized: true });
  if (token) {
    res.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
  }
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true, authorized: false });
  res.cookies.delete(AUTH_COOKIE_NAME);
  return res;
}
