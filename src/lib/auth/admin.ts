import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getAdminPasscode } from "@/lib/env";
import { RATE_LIMIT } from "@/lib/config";
import { createMemoryLimiter } from "./rate-limit";
import { getServiceClient } from "@/lib/supabase/server";
import { log } from "@/lib/log";

/**
 * Minimal admin auth (hackathon stand-in for real accounts): a shared
 * ADMIN_PASSCODE from server env. A successful login sets an httpOnly cookie
 * holding an HMAC derived from the passcode; changing the passcode logs
 * everyone out. Login and claim-code attempts are rate limited per IP
 * through a shared Supabase counter (see rateLimit below).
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

const WINDOW_SECONDS = RATE_LIMIT.windowSeconds;
const MAX_PER_WINDOW = RATE_LIMIT.maxPerWindow;

/**
 * Counts one attempt for `key` and returns false once the limit is exceeded.
 * Backed by the shared rate_limits table (migration 005) so every serverless
 * instance sees the same counter. Falls back to a per-instance in-memory
 * counter only if the database call fails.
 */
export async function rateLimit(key: string): Promise<boolean> {
  try {
    const { data, error } = await getServiceClient().rpc("hit_rate_limit", {
      p_key: key,
      p_max: MAX_PER_WINDOW,
      p_window_seconds: WINDOW_SECONDS,
    });
    if (!error && typeof data === "boolean") return data;
    log.warn("rate-limit", "using in-memory fallback", error?.message);
  } catch (err) {
    log.warn("rate-limit", "using in-memory fallback", err);
  }
  return memoryLimit(key);
}

const memoryLimit = createMemoryLimiter(WINDOW_SECONDS * 1000, MAX_PER_WINDOW);
