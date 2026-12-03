import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  scoutWebhook: process.env.SCOUT_WEBHOOK_URL || "",
  outreachWebhook: process.env.OUTREACH_WEBHOOK_URL || "",
  outreachSecret: process.env.OUTREACH_WEBHOOK_SECRET || "",
  stripeCheckout: process.env.STRIPE_CHECKOUT_URL || "",
  appUrl: process.env.NEXT_PUBLIC_APP_URL || "",
};

let client: SupabaseClient | null = null;

/** Returns a server-side Supabase client, or null in demo mode. */
export function supabase(): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseServiceKey) return null;
  if (!client) client = createClient(env.supabaseUrl, env.supabaseServiceKey, { auth: { persistSession: false } });
  return client;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function postJSON(url: string, body: unknown, headers: Record<string, string> = {}, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: "no-store",
    });
    const text = await res.text();
    let json: unknown = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 500) }; }
    return { ok: res.ok, status: res.status, json };
  } finally {
    clearTimeout(t);
  }
}
