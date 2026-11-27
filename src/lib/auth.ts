import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";

const COOKIE_NAME = "ps5tracker_auth";

function getConfiguredPin(): string {
  return process.env.APP_ACCESS_PIN?.trim() ?? "";
}

export function isPinProtectionEnabled(): boolean {
  return getConfiguredPin().length > 0;
}

function signToken(pin: string): string {
  const secret = process.env.VAPID_PRIVATE_KEY?.trim() || "ps5tracker-dubai-local-salt";
  return crypto.createHmac("sha256", secret).update(pin).digest("hex");
}

export function verifyPinValue(candidate: string): boolean {
  const expected = getConfiguredPin();
  if (!expected) return true;
  if (!candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function isRequestAuthorized(req?: NextRequest): Promise<boolean> {
  const expectedPin = getConfiguredPin();
  if (!expectedPin) return true;

  if (req) {
    const headerPin = req.headers.get("x-access-pin")?.trim() ?? "";
    if (headerPin && verifyPinValue(headerPin)) {
      return true;
    }
    const cookieVal = req.cookies.get(COOKIE_NAME)?.value ?? "";
    return cookieVal === signToken(expectedPin);
  }

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(COOKIE_NAME)?.value ?? "";
  return cookieVal === signToken(expectedPin);
}

export function createAuthCookieValue(): string | null {
  const pin = getConfiguredPin();
  if (!pin) return null;
  return signToken(pin);
}

export const AUTH_COOKIE_NAME = COOKIE_NAME;
