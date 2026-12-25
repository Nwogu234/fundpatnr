/**
 * Every Claude call goes through runClaude, which does two things for the admin area:
 *   1. refuses the call when the admin has stopped all spending;
 *   2. records the tokens Claude reports and what they cost, by day and kind of work.
 * The cost is worked out from published prices, so it is close to the bill but not the bill itself.
 */
import type { Pool } from "pg";

export type ClaudeWork = "reading" | "matching" | "research" | "writing" | "talk" | "tidy" | "replies";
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
    await q.query(
      `insert into claude_usage (feature, model, calls, input_tokens, output_tokens, cost_usd) values ($1, $2, 1, $3, $4, $5)
       on conflict (day, feature, model) do update set calls = claude_usage.calls + 1, input_tokens = claude_usage.input_tokens + excluded.input_tokens,
         output_tokens = claude_usage.output_tokens + excluded.output_tokens, cost_usd = claude_usage.cost_usd + excluded.cost_usd`,
      [work, served, input, u.output_tokens, costUsd(served, input, u.output_tokens)],
    ).catch((e) => console.error("recording Claude's cost failed", (e as Error).message));
  }
  return res;
}
