import "server-only";
import { Pool } from "pg";
import { SCHEMA_SQL } from "./schema";

export const env = {
  // Neon (via the Vercel integration) sets DATABASE_URL; POSTGRES_URL is accepted too.
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || "",
  authSecret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "",
  resendKey: process.env.AUTH_RESEND_KEY || process.env.RESEND_API_KEY || "",
  emailFrom: process.env.EMAIL_FROM || "",
  scoutWebhook: process.env.SCOUT_WEBHOOK_URL || "",
  outreachWebhook: process.env.OUTREACH_WEBHOOK_URL || "",
  outreachSecret: process.env.OUTREACH_WEBHOOK_SECRET || "",
  stripeCheckout: process.env.STRIPE_CHECKOUT_URL || "",
  appUrl: process.env.NEXT_PUBLIC_APP_URL || "",
};

/** True when sign-in has everything it needs: a database, a secret and a way to send the email. */
export const signInReady = () => !!(env.databaseUrl && env.authSecret && env.resendKey && env.emailFrom);

const g = globalThis as unknown as { __fpPool?: Pool; __fpSchema?: Promise<void> };

/** Shared Postgres pool, or null in demo mode (no DATABASE_URL). */
export function db(): Pool | null {
  if (!env.databaseUrl) return null;
  if (!g.__fpPool) {
    g.__fpPool = new Pool({ connectionString: env.databaseUrl, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
  }
  return g.__fpPool;
}

/**
 * Creates the tables on first use (every statement is idempotent), so a fresh
 * Neon database needs no manual migration step. Runs once per server instance.
 */
export function ensureSchema(): Promise<void> {
  const pool = db();
  if (!pool) return Promise.resolve();
  if (!g.__fpSchema) {
    g.__fpSchema = (async () => {
      const client = await pool.connect();
      try {
        await client.query("select pg_advisory_lock(727001)");
        await client.query(SCHEMA_SQL);
      } finally {
        await client.query("select pg_advisory_unlock(727001)").catch(() => {});
        client.release();
      }
    })().catch((e) => {
      g.__fpSchema = undefined; // retry on the next request
      throw e;
    });
  }
  return g.__fpSchema;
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
