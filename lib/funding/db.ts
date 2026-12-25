/**
 * Small helpers for the funding database. They take any pg Pool or Client, so
 * the nightly workers (run outside Next.js) and the app can both use them.
 */
import { createHash } from "node:crypto";
import { FALLBACK_PER_USD } from "./fx";

export interface Queryable {
  query<R = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: R[]; rowCount: number | null }>;
}

export type Job = { id: number; kind: string; payload: Record<string, unknown>; attempts: number };

/** Adds a job unless one with the same dedupe key is already waiting. Returns true if added. */
export async function enqueue(
  q: Queryable,
  kind: string,
  payload: Record<string, unknown> = {},
  opts: { dedupeKey?: string; priority?: number; runAfter?: Date; once?: boolean } = {},
): Promise<boolean> {
  if (opts.once) {
    // Never re-run a job with this key, even after it has finished.
    const r = await q.query(
      `insert into work_queue (kind, payload, dedupe_key, priority, run_after) values ($1, $2, $3, $4, coalesce($5, now()))
       on conflict (dedupe_key) do nothing returning id`,
      [kind, JSON.stringify(payload), opts.dedupeKey ?? null, opts.priority ?? 100, opts.runAfter ?? null],
    );
    return (r.rowCount ?? 0) > 0;
  }
  const r = await q.query(
    `insert into work_queue (kind, payload, dedupe_key, priority, run_after)
     values ($1, $2, $3, $4, coalesce($5, now()))
     on conflict (dedupe_key) do update
       set payload = excluded.payload, priority = least(work_queue.priority, excluded.priority),
           run_after = least(work_queue.run_after, excluded.run_after), done_at = null, attempts = 0, last_error = null
       where work_queue.done_at is not null
     returning id`,
    [kind, JSON.stringify(payload), opts.dedupeKey ?? null, opts.priority ?? 100, opts.runAfter ?? null],
  );
  return (r.rowCount ?? 0) > 0;
}

/**
 * Claims up to `limit` ready jobs for one worker. Jobs locked for over 15
 * minutes are treated as abandoned and can be claimed again.
 */
export async function claimJobs(q: Queryable, worker: string, limit = 10, kinds?: string[]): Promise<Job[]> {
  const r = await q.query<Job>(
    `update work_queue set locked_at = now(), locked_by = $1, attempts = attempts + 1
     where id in (
       select id from work_queue
       where done_at is null and run_after <= now() and attempts < max_attempts
         and (locked_at is null or locked_at < now() - interval '15 minutes')
         and ($3::text[] is null or kind = any($3))
       order by priority, run_after
       limit $2
       for update skip locked)
     returning id, kind, payload, attempts`,
    [worker, limit, kinds ?? null],
  );
  return r.rows;
}

export async function finishJob(q: Queryable, id: number): Promise<void> {
  await q.query(`update work_queue set done_at = now(), locked_at = null, locked_by = null, last_error = null where id = $1`, [id]);
}

/** Releases a failed job and retries it later, waiting longer after each failure. */
export async function failJob(q: Queryable, id: number, error: string): Promise<void> {
  await q.query(
    `update work_queue set locked_at = null, locked_by = null, last_error = left($2, 2000),
       run_after = now() + (interval '5 minutes' * power(4, least(attempts, 5)))
     where id = $1`,
    [id, error],
  );
}

/** Puts a job back untouched, for when the fault isn't the job's: the attempt doesn't count. */
export async function releaseJob(q: Queryable, id: number, error: string): Promise<void> {
  await q.query(
    `update work_queue set locked_at = null, locked_by = null, attempts = greatest(attempts - 1, 0), last_error = left($2, 2000),
       run_after = now() + interval '1 hour' where id = $1`,
    [id, error],
  );
}

/** Puts a job off until the daily allowances reset at midnight UTC. The attempt doesn't count. */
export async function postponeJob(q: Queryable, id: number, reason: string): Promise<void> {
  await q.query(
    `update work_queue set locked_at = null, locked_by = null, attempts = greatest(attempts - 1, 0), last_error = left($2, 2000),
       run_after = (date_trunc('day', now() at time zone 'utc') + interval '1 day 5 minutes') at time zone 'utc' where id = $1`,
    [id, reason],
  );
}

/** Records that a page or record was read. Returns the source id. */
export async function upsertSource(
  q: Queryable,
  s: { url: string; kind?: "web" | "api" | "open_data" | "search" | "founder_upload"; provider?: string; httpStatus?: number; contentHash?: string; nextFetchAt?: Date },
): Promise<number> {
  const domain = new URL(s.url).hostname.replace(/^www\./, "");
  const r = await q.query<{ id: number }>(
    `insert into sources (url, domain, kind, provider, http_status, content_hash, fetched_at, next_fetch_at)
     values ($1, $2, $3, $4, $5, $6, now(), $7)
     on conflict (url) do update set http_status = excluded.http_status, content_hash = coalesce(excluded.content_hash, sources.content_hash),
       provider = coalesce(excluded.provider, sources.provider), fetched_at = now(), next_fetch_at = excluded.next_fetch_at
     returning id`,
    [s.url, domain, s.kind ?? "web", s.provider ?? null, s.httpStatus ?? null, s.contentHash ?? null, s.nextFetchAt ?? null],
  );
  return r.rows[0].id;
}

/** Stores a claim with its evidence, retiring the previous value of the same field. */
export async function recordFact(
  q: Queryable,
  f: { entityType: "funder" | "programme" | "person" | "deal"; entityId: string; field: string; value: unknown; sourceId?: number; quote?: string; confidence?: number; extractedBy?: string },
): Promise<void> {
  await q.query(
    `update facts set superseded_at = now()
     where entity_type = $1 and entity_id = $2 and field = $3 and superseded_at is null and value <> $4::jsonb`,
    [f.entityType, f.entityId, f.field, JSON.stringify(f.value)],
  );
  await q.query(
    `insert into facts (entity_type, entity_id, field, value, source_id, quote, confidence, extracted_by)
     select $1, $2, $3, $4::jsonb, $5, $6, $7, $8
     where not exists (select 1 from facts where entity_type = $1 and entity_id = $2 and field = $3
                       and superseded_at is null and value = $4::jsonb and source_id is not distinct from $5)`,
    [f.entityType, f.entityId, f.field, JSON.stringify(f.value), f.sourceId ?? null, f.quote?.slice(0, 1000) ?? null, f.confidence ?? 0.5, f.extractedBy ?? "rule"],
  );
}

/**
 * Counts one call against a provider's daily allowance. Returns false (and
 * counts nothing) when the day's cap is already reached.
 */
export async function takeProviderCall(q: Queryable, provider: string, dailyCap: number, costUsd = 0): Promise<boolean> {
  const r = await q.query(
    `insert into provider_usage (provider, day, calls, cost_usd) values ($1, current_date, 1, $3)
     on conflict (provider, day) do update set calls = provider_usage.calls + 1, cost_usd = provider_usage.cost_usd + $3
       where provider_usage.calls < $2
     returning calls`,
    [provider, dailyCap, costUsd],
  );
  return (r.rowCount ?? 0) > 0;
}

export const hashValue = (v: string) => createHash("sha256").update(v.trim().toLowerCase()).digest("hex");

/** True if this email (or its domain) asked not to be contacted. */
export async function isSuppressed(q: Queryable, email: string): Promise<boolean> {
  const domain = email.split("@")[1] ?? "";
  const r = await q.query(
    `select 1 from suppression_list where (kind = 'email' and value_hash = $1) or (kind = 'domain' and value_hash = $2) limit 1`,
    [hashValue(email), hashValue(domain)],
  );
  return (r.rowCount ?? 0) > 0;
}

/** Converts an amount to USD and GBP using fx_rates, then rough fallback rates. Unknown currencies give nulls. */
export async function toUsdGbp(q: Queryable, amount: number | null, currency: string | null): Promise<{ usd: number | null; gbp: number | null }> {
  if (amount == null || !currency) return { usd: null, gbp: null };
  const r = await q.query<{ currency: string; per_usd: string }>(
    `select currency, per_usd from fx_rates where currency in ($1, 'GBP')`,
    [currency.toUpperCase()],
  );
  const rate = (c: string) => (c === "USD" ? 1 : Number(r.rows.find((x) => x.currency === c)?.per_usd ?? FALLBACK_PER_USD[c] ?? NaN));
  const usd = amount / rate(currency.toUpperCase());
  const gbp = usd * rate("GBP");
  return { usd: Number.isFinite(usd) ? Math.round(usd) : null, gbp: Number.isFinite(gbp) ? Math.round(gbp) : null };
}
