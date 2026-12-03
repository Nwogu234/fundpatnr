import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { anonKey, authClient } from "@/lib/auth";
import { env } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * Magic-link landing. Supports both the default PKCE link (?code=) and a custom
 * email template link (?token_hash=&type=). Sets the session cookie, then
 * sends the founder to their workspace.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const next = url.searchParams.get("next") || "/workspace";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/workspace";
  const fail = (reason: string) => NextResponse.redirect(new URL(`/workspace?signin=${encodeURIComponent(reason)}`, url.origin));

  if (!env.supabaseUrl || !anonKey) return fail("not-configured");
  const supabase = await authClient();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail("expired");
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return fail("expired");
  } else {
    return fail("missing");
  }
  return NextResponse.redirect(new URL(safeNext, url.origin));
}
