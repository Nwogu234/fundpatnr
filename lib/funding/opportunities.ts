import "server-only";
import { db } from "../server";

/**
 * Live opportunities for the public landing page: real programmes, open right now, with a
 * deadline we read from the programme's own page. Served from the funding database only
 * (no searches, no Claude), and the page caches the result for an hour.
 *
 * A record only makes the cut when it is something a founder can act on today:
 * - open, with a sourced deadline at least two days away
 * - its own official page (not a listing page shared by several records, not social media)
 * - a named organisation behind it
 * - not invitation-only
 */

export type Opportunity = {
  id: string;
  title: string;
  org: string;
  kind: string;
  amount: string;
  /** ISO date. */
  deadline: string;
  daysLeft: number;
  whoCanApply: string;
  equity: "none" | "takes" | null;
  summary: string;
  url: string;
  checkedAt: string | null;
};

/** Fewer than this and the section is hidden, so it never looks empty. */
export const MIN_TO_SHOW = 3;
const SHOW = 6;
/** At most this many from one part of the world, so the list reads as global. */
const PER_REGION = 2;

const KIND: Record<string, string> = { grant: "Grant", accelerator: "Accelerator", prize: "Competition", public_finance: "Public funding" };

const EUROPE = new Set(["EU", "EUROPE", "DE", "FR", "IE", "NL", "BE", "ES", "IT", "PT", "AT", "DK", "SE", "FI", "NO", "PL", "CZ", "EE", "LV", "LT", "CH", "GR", "HU", "RO"]);
const AFRICA = new Set(["AFRICA", "NG", "KE", "ZA", "GH", "EG", "RW", "TZ", "UG", "ET", "SN", "CI", "MA", "TN", "BW", "NA", "MZ", "AO", "ZM", "ZW", "CM"]);
const AMERICAS = new Set(["US", "CA", "MX", "BR", "CL", "CO", "AR", "PE", "LATAM"]);
const MENA = new Set(["MENA", "SA", "AE", "QA", "KW", "BH", "OM", "JO"]);

function regionOf(places: string[]): string {
  const p = places[0];
  if (!p || p === "GLOBAL") return "anywhere";
  if (p === "GB") return "GB";
  if (EUROPE.has(p)) return "europe";
  if (AFRICA.has(p)) return "africa";
  if (AMERICAS.has(p)) return "americas";
  if (MENA.has(p)) return "mena";
  return p;
}

const REGION_WORDS: Record<string, string> = {
  EU: "the EU", EUROPE: "Europe", AFRICA: "Africa", MENA: "the Middle East and North Africa", LATAM: "Latin America", GB: "the UK", US: "the US", AE: "the UAE",
};

let names: Intl.DisplayNames | null = null;
function placeName(code: string): string {
  if (REGION_WORDS[code]) return REGION_WORDS[code];
  try {
    names ??= new Intl.DisplayNames(["en-GB"], { type: "region" });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function whoCanApply(places: string[]): string {
  const real = places.filter((p) => p !== "GLOBAL");
  if (!real.length) return places.includes("GLOBAL") ? "Founders anywhere" : "See the official page";
  const words = real.map(placeName);
  if (words.length > 4) return `Startups in ${words.slice(0, 3).join(", ")} and ${words.length - 3} more countries`;
  return `Startups in ${listWords(words)}`;
}

function money(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString("en-GB")} ${currency}`;
  }
}

export function amountText(min: number | null, max: number | null, currency: string | null): string {
  if (!currency || (min == null && max == null)) return "Not published";
  if (min != null && max != null && min !== max) return `${money(min, currency)} to ${money(max, currency)}`;
  if (max != null && min == null) return `Up to ${money(max, currency)}`;
  return money((max ?? min)!, currency);
}

type Row = {
  id: string; title: string; org: string; category: string; invests_in: string[]; deadline: string; days_left: number;
  amount_currency: string | null; amount_min: string | null; amount_max: string | null; equity_taken: boolean | null;
  summary: string | null; url: string; last_verified_at: string | null;
};

/** Picks a varied list: soonest deadline first, at most two from one region, then fills any gaps. */
export function pickVaried<T extends { region: string }>(rows: T[], n = SHOW, perRegion = PER_REGION): T[] {
  const out: T[] = [];
  const count = new Map<string, number>();
  for (const r of rows) {
    if (out.length >= n) break;
    if ((count.get(r.region) ?? 0) >= perRegion) continue;
    out.push(r);
    count.set(r.region, (count.get(r.region) ?? 0) + 1);
  }
  for (const r of rows) {
    if (out.length >= n) break;
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

export async function liveOpportunities(): Promise<Opportunity[]> {
  const pool = db();
  if (!pool) return [];
  try {
    const { rows } = await pool.query<Row>(
      `select p.id::text, p.title, f.name as org, p.category, p.invests_in, p.deadline::text, (p.deadline - current_date) as days_left,
              p.amount_currency, p.amount_min, p.amount_max, p.equity_taken, p.summary, p.url, p.last_verified_at::text
         from programmes p
         join funders f on f.id = p.funder_id
        where p.status = 'open'
          and p.deadline >= current_date + 2
          and (p.opens_at is null or p.opens_at <= current_date)
          and p.category in ('grant', 'accelerator', 'prize', 'public_finance')
          and p.url ~* '^https?://'
          and p.url !~* '^https?://([a-z0-9-]+\\.)*(linkedin|facebook|instagram|twitter|x|t)\\.(com|co)/'
          and coalesce(p.eligibility, '') !~* 'invit'
          and coalesce(p.summary, '') !~* 'invit'
          and not exists (select 1 from programmes p2 where p2.url = p.url and p2.id <> p.id)
          and exists (select 1 from facts x where x.entity_type = 'programme' and x.entity_id = p.id::text
                        and x.field = 'deadline' and x.superseded_at is null)
        order by p.deadline, p.trust_score desc
        limit 40`,
    );
    const seen = new Set<string>();
    const unique = rows.filter((r) => {
      const key = r.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const picked = pickVaried(unique.map((r) => ({ ...r, region: regionOf(r.invests_in) })));
    return picked.map((r) => ({
      id: r.id,
      title: r.title,
      org: r.org,
      kind: KIND[r.category] ?? "Funding",
      amount: amountText(r.amount_min == null ? null : Number(r.amount_min), r.amount_max == null ? null : Number(r.amount_max), r.amount_currency),
      deadline: r.deadline,
      daysLeft: Number(r.days_left),
      whoCanApply: whoCanApply(r.invests_in ?? []),
      equity: r.equity_taken === false ? "none" : r.equity_taken === true ? "takes" : null,
      summary: (r.summary ?? "").trim(),
      url: r.url,
      checkedAt: r.last_verified_at,
    }));
  } catch (e) {
    console.error("live opportunities lookup failed", (e as Error).message);
    return [];
  }
}
