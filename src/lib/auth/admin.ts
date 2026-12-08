import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getAdminPasscode } from "@/lib/env";

/**
 * Minimal admin auth (hackathon stand-in for real accounts): a shared
 * ADMIN_PASSCODE from server env. A successful login sets an httpOnly cookie
 * holding an HMAC derived from the passcode; changing the passcode logs
 * everyone out. Login attempts are rate limited per IP in memory.
 */
export const ADMIN_COOKIE = "lf_admin";

function sessionToken(passcode: string): string {
  return createHmac("sha256", passcode).update("lf-admin-session-v1").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPasscode(input: string): string | null {
  const passcode = getAdminPasscode();
  if (!passcode) return null;
  return safeEqual(input, passcode) ? sessionToken(passcode) : null;
}

export async function isAdmin(): Promise<boolean> {
  const passcode = getAdminPasscode();
  if (!passcode) return false;
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  return Boolean(value && safeEqual(value, sessionToken(passcode)));
}

const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5;

export function rateLimitLogin(key: string, now = Date.now()): boolean {
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_PER_WINDOW;
}
