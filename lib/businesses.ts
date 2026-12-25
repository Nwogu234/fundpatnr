import "server-only";
import type { Pool, PoolClient } from "pg";
import type { Queryable } from "./funding/db";
import type { BusinessSummary, Intake } from "./types";

/**
 * One account can hold several businesses. Each business is its own row in `workspaces`, so
 * everything keyed by workspace_id (matches, outreach, applications, alerts) stays separate.
 * The founder's first business is the row that has user_id: it is the account, and it owns the
 * plan. Every other business points at it with parent_id and has no user_id.
 *
 * Limits belong to the account, never to a business, so adding a business never adds usage.
 */

/** Every business on the account that business $1 belongs to, removed ones included, so removing one never resets a limit. */
export const ACCOUNT_BUSINESSES = `(select id from workspaces where coalesce(parent_id, id) = (select coalesce(parent_id, id) from workspaces where id = $1))`;

/** Every business with the person it belongs to as `owner`, for counting people rather than businesses. */
export const OWNED_BUSINESSES = `(select b.*, coalesce(b.user_id, a.user_id) as owner from workspaces b left join workspaces a on a.id = b.parent_id)`;

/** The name a founder's daily web searches are counted under: one allowance for the whole account. */
export async function allowanceKeyFor(q: Queryable, workspaceId: string): Promise<string> {
  const { rows } = await q.query<{ id: string }>(`select coalesce(parent_id, id)::text as id from workspaces where id = $1`, [workspaceId]);
  return `founder:${rows[0]?.id ?? workspaceId}`;
}

/** The account's businesses, first one first, split into the ones in use and the ones taken off. */
export async function listBusinesses(q: Queryable, accountId: string): Promise<{ businesses: BusinessSummary[]; removed: BusinessSummary[] }> {
  const { rows } = await q.query<{ id: string; name: string; logo: string; color: string | null; main: boolean; archived: boolean }>(
    `select id::text as id,
            coalesce(nullif(trim(data->'profile'->>'name'), ''), nullif(trim(data->'intake'->>'companyName'), ''), '') as name,
            coalesce(data->'profile'->>'logoUrl', '') as logo,
            data->'profile'->'colors'->>0 as color,
            parent_id is null as main,
            archived_at is not null as archived
       from workspaces where id = $1 or parent_id = $1
      order by parent_id is not null, created_at`,
    [accountId],
  );
  const pick = (archived: boolean) =>
    rows.filter((r) => r.archived === archived).map((r) => ({ id: r.id, name: r.name, logoUrl: r.logo, color: r.color ?? undefined, main: r.main }));
  return { businesses: pick(false), removed: pick(true) };
}

/** Runs one change with the account row locked, so two clicks at once can't go past the limit. */
async function withAccount<T>(pool: Pool, accountId: string, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select 1 from workspaces where id = $1 for update`, [accountId]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

async function isFull(c: PoolClient, accountId: string, limit: number): Promise<boolean> {
  const { rows } = await c.query<{ n: number }>(
    `select count(*)::int as n from workspaces where (id = $1 or parent_id = $1) and archived_at is null`,
    [accountId],
  );
  return (rows[0]?.n ?? 0) >= limit;
}

/** Adds an empty business. Returns its id, or null when the plan's limit is reached. */
export function addBusiness(pool: Pool, accountId: string, limit: number, intake: Intake): Promise<string | null> {
  return withAccount(pool, accountId, async (c) => {
    if (await isFull(c, accountId, limit)) return null;
    const { rows } = await c.query<{ id: string }>(
      `insert into workspaces (id, parent_id, data) values (gen_random_uuid(), $1, $2::jsonb) returning id::text as id`,
      [accountId, JSON.stringify({ intake })],
    );
    return rows[0].id;
  });
}

/** Takes a business off the account. Nothing is deleted, so it can come back. The first business always stays. */
export async function removeBusiness(q: Queryable, accountId: string, id: string): Promise<boolean> {
  const r = await q.query(`update workspaces set archived_at = now() where id = $2 and parent_id = $1 and archived_at is null returning id`, [accountId, id]);
  return r.rows.length > 0;
}

export function restoreBusiness(pool: Pool, accountId: string, limit: number, id: string): Promise<"ok" | "full" | "missing"> {
  return withAccount(pool, accountId, async (c) => {
    if (await isFull(c, accountId, limit)) return "full";
    const r = await c.query(`update workspaces set archived_at = null where id = $2 and parent_id = $1 and archived_at is not null returning id`, [accountId, id]);
    return r.rows.length ? "ok" : "missing";
  });
}
