/**
 * Every Claude call goes through runClaude, which does two things for the admin area:
 *   1. refuses the call when the admin has stopped all spending;
 *   2. records the tokens Claude reports and what they cost, by day and kind of work, and
 *      against the founder's account when the work is for one (their monthly limit is in ai-gate.ts).
 * The cost is worked out from published prices, so it is close to the bill but not the bill itself.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Pool } from "pg";

export type ClaudeWork = "reading" | "matching" | "research" | "writing" | "talk" | "tidy" | "replies" | "tests";
export type Spending = "on" | "background_off" | "all_off";

/** Dollars per million tokens, from Anthropic's price list (checked December 2026). `long` applies to prompts over 100,000 tokens. */
const PRICES: Record<string, { input: number; output: number; long?: { input: number; output: number } }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, long: { input: 0.5, output: 2.5 } },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5-6": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
};
/** A model we don't have a price for is counted at the highest one, so a surprise never looks cheap. */
const UNKNOWN = { input: 5, output: 25 };

export function costUsd(model: string, input: number, output: number): number {
  const p = PRICES[model] ?? UNKNOWN;
  const rate = p === UNKNOWN || !("long" in p) || !p.long || input <= 100_000 ? p : p.long;
  return (input * rate.input + output * rate.output) / 1_000_000;
}

export class SpendingPausedError extends Error {
  constructor() { super("Spending is stopped from the admin area"); this.name = "SpendingPausedError"; }
}

/** The app's shared pool (lib/server.ts). Null in demo mode and in scripts, where nothing is recorded. */
const pool = () => (globalThis as unknown as { __fpPool?: Pool }).__fpPool ?? null;

let known: { value: Spending; at: number } | null = null;

/** Whether paid work may run. Remembered for 10 seconds, so a stop takes effect almost at once. */
export async function spending(): Promise<Spending> {
  const q = pool();
  if (!q) return "on";
  if (known && Date.now() - known.at < 10_000) return known.value;
  try {
    const { rows } = await q.query<{ value: Spending }>(`select value from app_settings where key = 'spending'`);
    known = { value: rows[0]?.value ?? "on", at: Date.now() };
    return known.value;
  } catch (e) {
    console.error("reading the spending switch failed", (e as Error).message);
    // Keep the last known answer: a database blip must not undo a stop.
    return known?.value ?? "on";
  }
}

export async function setSpending(value: Spending): Promise<void> {
  const q = pool();
  if (!q) return;
  await q.query(
    `insert into app_settings (key, value) values ('spending', $1) on conflict (key) do update set value = excluded.value, updated_at = now()`, [value]);
  known = { value, at: Date.now() };
}

/** Who the Claude calls in the current request are for. Empty for overnight work. */
type Payer = { accountId?: string; test?: true };
const payer = new AsyncLocalStorage<Payer>();

/**
 * Opens a record of who this request's Claude calls are for, to be filled in once we know.
 * Call it before the first await: that is what makes it reach the rest of the request.
 */
export function openPayer(): Payer {
  const p: Payer = {};
  payer.enterWith(p);
  return p;
}

/** Our own test runs: they count as "tests" on the costs page, not as founders' work. */
export const asTest = <T,>(run: () => Promise<T>): Promise<T> => payer.run({ test: true }, run);

/** What Claude has cost one founder's account in the last 30 days, in pounds. */
export async function founderSpendGbp(q: Pick<Pool, "query">, accountId: string): Promise<number> {
  const { rows } = await q.query<{ gbp: string }>(
    `select coalesce(sum(cost_usd), 0) * coalesce((select per_usd from fx_rates where currency = 'GBP'), 0.76) as gbp
       from founder_claude_usage where account_id = $1 and day > current_date - 30`, [accountId]);
  return Number(rows[0]?.gbp ?? 0);
}

type Answer = { model: string; usage: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null } };

export async function runClaude<T extends Answer>(work: ClaudeWork, model: string, call: () => Promise<T>): Promise<T> {
  if ((await spending()) === "all_off") throw new SpendingPausedError();
  const res = await call();
  const q = pool();
  if (q) {
    const u = res.usage;
    // FundPatnr doesn't use prompt caching; if that changes, cached tokens count at the full price here.
    const input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    const served = PRICES[res.model] ? res.model : model;
    const usd = costUsd(served, input, u.output_tokens);
    const who = payer.getStore();
    await q.query(
      `insert into claude_usage (feature, model, calls, input_tokens, output_tokens, cost_usd) values ($1, $2, 1, $3, $4, $5)
       on conflict (day, feature, model) do update set calls = claude_usage.calls + 1, input_tokens = claude_usage.input_tokens + excluded.input_tokens,
         output_tokens = claude_usage.output_tokens + excluded.output_tokens, cost_usd = claude_usage.cost_usd + excluded.cost_usd`,
      [who?.test ? "tests" : work, served, input, u.output_tokens, usd],
    ).catch((e) => console.error("recording Claude's cost failed", (e as Error).message));
    if (who?.accountId) {
      await q.query(
        `insert into founder_claude_usage (account_id, calls, cost_usd) values ($1, 1, $2)
         on conflict (account_id, day) do update set calls = founder_claude_usage.calls + 1, cost_usd = founder_claude_usage.cost_usd + excluded.cost_usd`,
        [who.accountId, usd],
      ).catch((e) => console.error("recording a founder's cost failed", (e as Error).message));
    }
  }
  return res;
}
