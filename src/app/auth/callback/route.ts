import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/redirect";

/** OAuth redirect target: exchanges the code for a session cookie. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"));

  if (code) {
    const supabase = await createAuthClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  const reason = url.searchParams.get("error_description") ?? "Sign-in was cancelled or failed";
  return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(reason.slice(0, 120))}`, url.origin));
}
