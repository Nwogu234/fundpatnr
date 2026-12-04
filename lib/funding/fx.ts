/**
 * Currency rates for turning published amounts into pounds and dollars.
 * Daily rates come free from the European Central Bank via Frankfurter (no key).
 * Currencies the ECB doesn't publish (naira, shilling, cedi and others) use the
 * rough fallback below, which is good enough to rank a cheque size, not to quote it.
 */
import type { Queryable } from "./db";

/** Units of each currency per 1 USD, approximate (late 2026). Used only when no daily rate is stored. */
export const FALLBACK_PER_USD: Record<string, number> = {
  USD: 1, GBP: 0.76, EUR: 0.87, CHF: 0.8, CAD: 1.38, AUD: 1.52, NZD: 1.7, JPY: 150, CNY: 7.2, INR: 88, SGD: 1.3, HKD: 7.8,
  NGN: 1500, KES: 129, GHS: 12, ZAR: 17.5, EGP: 48, MAD: 9.2, RWF: 1440, UGX: 3600, TZS: 2500, ETB: 140,
  AED: 3.67, SAR: 3.75, QAR: 3.64, KWD: 0.31, BHD: 0.38, OMR: 0.38, JOD: 0.71, TRY: 41, ILS: 3.3,
  BRL: 5.4, MXN: 18.5, COP: 3900, CLP: 950, ARS: 1400, PKR: 282, BDT: 122, IDR: 16300, MYR: 4.2, PHP: 58, THB: 32, VND: 26000,
  SEK: 9.5, NOK: 10.1, DKK: 6.5, PLN: 3.7, CZK: 21, HUF: 340, RON: 4.4,
};

/** Refreshes stored rates from the ECB at most once a day. Never throws. */
export async function refreshFx(q: Queryable): Promise<number> {
  try {
    const fresh = await q.query(`select 1 from fx_rates where currency = 'GBP' and as_of >= current_date - 1`);
    if (fresh.rows.length) return 0;
    const res = await fetch("https://api.frankfurter.app/latest?from=USD", { signal: AbortSignal.timeout(8000) });
    const body = (res.ok ? await res.json() : null) as { date?: string; rates?: Record<string, number> } | null;
    const rates: Record<string, number> = { ...FALLBACK_PER_USD, ...(body?.rates ?? {}), USD: 1 };
    const date = body?.date ?? new Date().toISOString().slice(0, 10);
    const cur = Object.keys(rates);
    await q.query(
      `insert into fx_rates (currency, per_usd, as_of) select * from unnest($1::text[], $2::numeric[], $3::date[])
       on conflict (currency) do update set per_usd = excluded.per_usd, as_of = excluded.as_of`,
      [cur, cur.map((c) => rates[c]), cur.map(() => date)],
    );
    return cur.length;
  } catch (e) {
    console.error("fx refresh failed", (e as Error).message);
    return 0;
  }
}

/** Fills in pound and dollar amounts on rows saved before rates were available. */
export async function backfillAmounts(q: Queryable): Promise<void> {
  try {
    await q.query(
      `update programmes p set amount_min_usd = round(p.amount_min / r.per_usd), amount_max_usd = round(p.amount_max / r.per_usd),
              amount_min_gbp = round(p.amount_min / r.per_usd * g.per_usd), amount_max_gbp = round(p.amount_max / r.per_usd * g.per_usd)
         from fx_rates r, fx_rates g
        where r.currency = upper(p.amount_currency) and g.currency = 'GBP'
          and (p.amount_min is not null or p.amount_max is not null) and p.amount_max_gbp is null and p.amount_min_gbp is null`,
    );
    await q.query(
      `update funders f set cheque_min_usd = round(f.cheque_min / r.per_usd), cheque_max_usd = round(f.cheque_max / r.per_usd),
              cheque_min_gbp = round(f.cheque_min / r.per_usd * g.per_usd), cheque_max_gbp = round(f.cheque_max / r.per_usd * g.per_usd)
         from fx_rates r, fx_rates g
        where r.currency = upper(f.cheque_currency) and g.currency = 'GBP'
          and (f.cheque_min is not null or f.cheque_max is not null) and f.cheque_max_gbp is null and f.cheque_min_gbp is null`,
    );
  } catch (e) {
    console.error("amount backfill failed", (e as Error).message);
  }
}
