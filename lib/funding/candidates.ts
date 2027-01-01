/**
 * Loads real funding from the funding database as scout targets for one
 * founder, filtered by where they are and where they're registered. Scoring
 * stays in lib/matching.ts so real and demo targets rank the same way.
 */
import type { Queryable } from "./db";
import { groupCopies, pageRank } from "./copies";
import { scoreTarget } from "../matching";
import { cleanPrefs } from "../prefs";
import type { Channel, FundingType, Intake, Target, TargetKind } from "../types";

/** Country words a founder might type, to ISO codes. Regions they belong to follow. */
const COUNTRIES: [RegExp, string, string[]][] = [
  [/\b(uk|united kingdom|england|scotland|wales|northern ireland|london|manchester|birmingham|leeds|bristol|edinburgh|glasgow|cardiff|belfast)\b/i, "GB", ["EUROPE"]],
  [/\b(us|usa|united states|america|new york|san francisco|california|texas|boston|chicago)\b/i, "US", []],
  [/\b(nigeria|lagos|abuja|ibadan|port harcourt|kano)\b/i, "NG", ["AFRICA"]],
  [/\b(saudi|ksa|riyadh|jeddah|dammam)\b/i, "SA", ["MENA"]],
  [/\b(kenya|nairobi|mombasa)\b/i, "KE", ["AFRICA"]],
  [/\b(south africa|cape town|johannesburg|durban)\b/i, "ZA", ["AFRICA"]],
  [/\b(ghana|accra|kumasi)\b/i, "GH", ["AFRICA"]],
  [/\b(egypt|cairo|alexandria)\b/i, "EG", ["AFRICA", "MENA"]],
  [/\b(uae|dubai|abu dhabi|emirates)\b/i, "AE", ["MENA"]],
  [/\b(india|bangalore|bengaluru|mumbai|delhi)\b/i, "IN", []],
  [/\b(canada|toronto|vancouver|montreal)\b/i, "CA", []],
  [/\b(ireland|dublin)\b/i, "IE", ["EU", "EUROPE"]],
  [/\b(germany|berlin|munich)\b/i, "DE", ["EU", "EUROPE"]],
  [/\b(france|paris|lyon)\b/i, "FR", ["EU", "EUROPE"]],
  [/\b(spain|madrid|barcelona)\b/i, "ES", ["EU", "EUROPE"]],
  [/\b(portugal|lisbon|porto)\b/i, "PT", ["EU", "EUROPE"]],
  [/\b(netherlands|holland|amsterdam|rotterdam)\b/i, "NL", ["EU", "EUROPE"]],
  [/\b(estonia|tallinn)\b/i, "EE", ["EU", "EUROPE"]],
  [/\b(lithuania|vilnius)\b/i, "LT", ["EU", "EUROPE"]],
  [/\b(italy|rome|milan)\b/i, "IT", ["EU", "EUROPE"]],
  [/\b(chile|santiago)\b/i, "CL", ["LATAM"]],
  [/\b(brazil|brasil|s[aã]o paulo|rio de janeiro)\b/i, "BR", ["LATAM"]],
  [/\b(mexico|méxico|mexico city|guadalajara)\b/i, "MX", ["LATAM"]],
  [/\b(colombia|bogot[aá]|medell[ií]n)\b/i, "CO", ["LATAM"]],
  [/\b(argentina|buenos aires)\b/i, "AR", ["LATAM"]],
  [/\b(peru|per[uú]|lima)\b/i, "PE", ["LATAM"]],
  [/\b(uruguay|montevideo)\b/i, "UY", ["LATAM"]],
  [/\b(singapore)\b/i, "SG", ["ASIA"]],
  [/\b(south korea|korea|seoul)\b/i, "KR", ["ASIA"]],
  [/\b(japan|tokyo)\b/i, "JP", ["ASIA"]],
  [/\b(australia|sydney|melbourne)\b/i, "AU", []],
];

/** A country and the regions it belongs to, the way funding records name them. */
export function placesForCountry(code: string): string[] {
  return ["GLOBAL", code, ...(COUNTRIES.find(([, c]) => c === code)?.[2] ?? [])];
}

/** Regions a founder might say they'd move to, and the countries in them. */
const REGIONS: [RegExp, string[]][] = [
  [/\b(latin america|latam|south america|central america)\b/i, ["CL", "BR", "MX", "CO", "AR", "PE", "UY", "CR", "EC", "PA"]],
  [/\b(europe|eu|european union)\b/i, ["ES", "PT", "NL", "EE", "LT", "IT", "FR", "DE", "IE", "BE", "AT", "DK", "SE", "FI", "PL", "CZ", "GR", "LV", "HR", "SI", "SK", "LU", "MT", "CY", "BG", "RO", "HU", "GB", "CH", "NO"]],
  [/\b(asia|southeast asia|east asia)\b/i, ["SG", "KR", "JP", "TW", "HK", "MY", "TH", "ID", "VN", "PH"]],
  [/\b(middle east|gulf|mena)\b/i, ["AE", "SA", "QA", "BH", "OM", "EG", "JO"]],
  [/\b(africa)\b/i, ["NG", "KE", "ZA", "GH", "EG", "RW", "MA", "SN"]],
];

/**
 * Where a founder would move for the right funding, as country codes, or ["ANY"] for anywhere.
 * Empty means they'd rather stay put, so programmes that need a move aren't shown.
 */
export function moveCodesFor(intake: Pick<Intake, "moveTo">): string[] {
  const m = (intake.moveTo ?? "").trim();
  if (!m || /^(no|none|nope|stay)$/i.test(m)) return [];
  if (/^(anywhere|any|yes|everywhere|open)$/i.test(m)) return ["ANY"];
  const codes = new Set<string>();
  let rest = m;
  for (const [re, list] of REGIONS) {
    if (re.test(rest)) { list.forEach((c) => codes.add(c)); rest = rest.replace(new RegExp(re.source, "gi"), " "); }
  }
  // Regions come out first, so "Latin America" isn't read as "America".
  for (const [re, code] of COUNTRIES) if (re.test(rest)) codes.add(code);
  return [...codes];
}

/** Whether a founder would move to take part in a programme that needs them in one of these countries. */
export function wouldMoveFor(moveCodes: string[], relocateTo?: string[]): boolean {
  if (!relocateTo?.length || !moveCodes.length) return false;
  return moveCodes.includes("ANY") || relocateTo.some((c) => moveCodes.includes(c));
}

export function placesFor(intake: Intake): string[] {
  const codes = new Set<string>(["GLOBAL"]);
  for (const [re, code, regions] of COUNTRIES) {
    if (re.test(intake.location ?? "")) { codes.add(code); regions.forEach((r) => codes.add(r)); }
  }
  if (intake.status === "uk_ltd") { codes.add("GB"); codes.add("EUROPE"); }
  return [...codes];
}

/** Programmes: what the money is. */
const KIND: Record<string, TargetKind> = {
  angel: "angel", angel_network: "angel", tax_relief_fund: "angel",
  vc: "micro_vc", corporate: "micro_vc", accelerator: "micro_vc",
  grant: "grant", prize: "grant", public_finance: "grant", alternative: "grant",
};

/** Funders are organisations and people that invest, so only a grant-maker counts as a grant. */
const FUNDER_KIND: Record<string, TargetKind> = { angel: "angel", angel_network: "angel", grant: "grant" };

/** Plain words for each category, so a government fund isn't shown as a grant. */
const LABEL: Record<string, Record<"programme" | "funder", string>> = {
  angel: { programme: "Angel investment", funder: "Angel investor" },
  angel_network: { programme: "Angel network", funder: "Angel network" },
  tax_relief_fund: { programme: "Tax relief", funder: "Tax relief fund" },
  vc: { programme: "Venture fund", funder: "Venture fund" },
  corporate: { programme: "Corporate programme", funder: "Corporate investor" },
  accelerator: { programme: "Accelerator", funder: "Accelerator" },
  grant: { programme: "Grant", funder: "Grant funder" },
  prize: { programme: "Prize or competition", funder: "Prize or competition" },
  public_finance: { programme: "Public funding", funder: "Government investment fund" },
  alternative: { programme: "Alternative finance", funder: "Alternative finance" },
};

const STAGES_ALL: Target["stages"] = ["idea", "prototype", "live", "revenue"];
const STAGE_MAP: Record<string, Target["stages"]> = {
  idea: ["idea"], pre_seed: ["idea", "prototype"], seed: ["prototype", "live"], series_a: ["revenue"], growth: ["revenue"],
};

type DealRow = { company: string; round: string | null; on: string | null; what: string | null; url: string | null };
type Row = {
  id: string; type: "programme" | "funder"; name: string; org: string | null; category: string; summary: string | null;
  sectors: string[]; stages: string[]; min_gbp: string | null; max_gbp: string | null; deadline: string | null;
  rolling: boolean | null; url: string | null; last_verified_at: string | null; route_kind: string | null; route_value: string | null; invests_in: string[];
  deals: DealRow[] | null; reasons: string[] | null; hit_urls: string[] | null;
  relocate_to: string[] | null; visa_support: boolean | null; recurs: string | null; status: string | null; equity_taken: boolean | null; page_offers: number;
};

function toTarget(r: Row): Target {
  const stages = [...new Set(r.stages.flatMap((s) => STAGE_MAP[s] ?? []))];
  const contact = r.route_value ?? r.url ?? "";
  const kind: TargetKind = r.type === "funder" ? FUNDER_KIND[r.category] ?? "micro_vc" : KIND[r.category] ?? "grant";
  const channel: Channel = r.route_kind === "generic_email" || r.route_kind === "work_email" ? "Direct Cold Email" : contact || kind === "grant" ? "Application Portal" : "Warm Intro / LinkedIn";
  // An investor isn't "open all year": only programmes have application windows.
  const closedNow = r.status === "closed";
  const timing = closedNow && r.recurs
    ? `Closed for now. Runs ${r.recurs}, so get ready for the next round`
    : r.status === "upcoming" ? "Not open yet. Its page says applications open later"
    : r.deadline ? `Closes ${new Date(r.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : r.type === "programme" && r.rolling ? "Open all year" : "";
  const min = Math.round(Number(r.min_gbp ?? 0));
  const max = Math.round(Number(r.max_gbp ?? r.min_gbp ?? 0));
  const deals = (r.deals ?? []).filter((d) => d.company);
  const sourceUrl = r.url ?? r.hit_urls?.[0] ?? deals.find((d) => d.url)?.url ?? undefined;
  return {
    id: `${r.type}-${r.id}`,
    kind,
    label: LABEL[r.category]?.[r.type],
    category: r.category,
    places: r.invests_in ?? [],
    name: r.name,
    org: r.org ?? "",
    chequeMin: min,
    chequeMax: Math.max(max, min),
    stages: stages.length ? stages : STAGES_ALL,
    sectors: r.sectors.length ? r.sectors : ["generalist"],
    requiresUkLtd: false,
    seis: r.category === "tax_relief_fund",
    channel,
    contact,
    thesis: r.summary ?? (deals.length ? `Has backed ${deals.map((d) => d.company).join(", ")}.` : ""),
    timing,
    illustrative: false,
    source: "live",
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(r.relocate_to?.length ? { relocateTo: r.relocate_to } : {}),
    ...(r.visa_support ? { visa: true } : {}),
    ...(r.equity_taken === false ? { equityFree: true } : {}),
    ...(closedNow && r.recurs ? { recurs: r.recurs } : {}),
    ...(r.last_verified_at ? { checkedAt: new Date(r.last_verified_at).toISOString() } : {}),
    ...(r.reasons?.length ? { why: [...new Set(r.reasons)].slice(0, 3), foundForYou: true } : {}),
    ...(deals.length ? { evidence: deals.map((d) => ({ label: [d.company, d.round, d.on?.slice(0, 4)].filter(Boolean).join(" · "), ...(d.what ? { what: d.what } : {}), ...(d.url ? { url: d.url } : {}) })) } : {}),
  };
}

/** How each kind of money a founder can ask for is filed. Loans and money from customers have no category of their own. */
const CATEGORIES_OF: Partial<Record<FundingType, string[]>> = {
  accelerator: ["accelerator"], grant: ["grant", "prize", "public_finance"], angel: ["angel", "angel_network"], fund: ["vc", "corporate"], loan: ["alternative", "public_finance"],
};

const DEALS_SQL = (fid: string) => `(select json_agg(json_build_object('company', d.company_name, 'round', d.round, 'on', d.announced_on::text, 'what', d.sector, 'url', s.url))
   from (select * from deals where funder_id = ${fid} order by announced_on desc nulls last, created_at desc limit 3) d
   left join sources s on s.id = d.source_id)`;

/** How many one founder's list starts from. Haiku screens all of them, so this caps the cost of a match. */
const CANDIDATES = 300;
/** A funder's own page is worth this much more than an article about it, on the rule score's scale of 0 to 97. */
const OWN_PAGE = 6;
/**
 * Places kept for money that isn't an investor's. Investors are tagged with exact trades and so score
 * higher than grants and loans open to any business, which would otherwise be crowded out.
 */
const KEPT_FOR: [(t: Target) => boolean, number][] = [
  [(t) => t.kind === "grant", 150],
  [(t) => t.category === "accelerator", 50],
];

/** Merges copies of one scheme, then keeps the ones that look closest to this founder. */
function pickCandidates(rows: Row[], intake: Intake): Target[] {
  const rank = (r: Row) => (r.type === "programme" ? pageRank(r.url, r.name, r.org, r.page_offers) : 1);
  const groups = groupCopies(rows, (r) => ({ type: r.type, name: r.name, org: r.org, url: r.url, places: r.invests_in ?? [], max: Number(r.max_gbp ?? 0), rank: rank(r) }));
  const ranked = groups
    .map(([best, ...copies]) => {
      const all = [best, ...copies];
      // What the founder's own search found stays with the scheme, whichever copy is shown.
      const target = toTarget({ ...best, reasons: all.flatMap((r) => r.reasons ?? []), hit_urls: all.flatMap((r) => r.hit_urls ?? []) });
      return { target, score: (scoreTarget(target, intake).match ?? 0) + (rank(best) > 0 ? OWN_PAGE : 0) };
    })
    .sort((a, b) => Number(!!b.target.foundForYou) - Number(!!a.target.foundForYou) || b.score - a.score)
    .map((x) => x.target);
  const kept = new Set(ranked.filter((t) => t.foundForYou).slice(0, CANDIDATES));
  for (const [is, places] of KEPT_FOR) for (const t of ranked.filter(is).slice(0, places)) if (kept.size < CANDIDATES) kept.add(t);
  for (const t of ranked) if (kept.size < CANDIDATES) kept.add(t);
  return ranked.filter((t) => kept.has(t));
}

/**
 * Up to 300 open programmes and active funders that accept founders from these places
 * (or that need a move the founder said they'd make),
 * plus everything the founder's own search found, with why each fits them. The same
 * scheme saved from several pages counts once. Found-for-you records come first, then the closest fits.
 */
export async function loadCandidates(q: Queryable, intake: Intake, workspaceId?: string): Promise<Target[]> {
  const places = placesFor(intake);
  const { rows } = await q.query<Row>(
    `with hits as (select entity_type, entity_id, reasons, urls from scout_hits where workspace_id = $2::uuid),
     pages as (select url, count(*)::int as n from programmes where url is not null and status <> 'unknown' group by url)
     select x.*, h.reasons, h.urls as hit_urls, coalesce(pg.n, 1) as page_offers from (
       select p.id::text, 'programme' as type, p.title as name, f.name as org, p.category, p.summary, p.sectors, p.stages,
              p.amount_min_gbp as min_gbp, p.amount_max_gbp as max_gbp, p.deadline::text, p.rolling, p.url,
              r.kind as route_kind, r.value as route_value, p.invests_in, p.trust_score, p.last_verified_at,
              ${DEALS_SQL("p.funder_id")} as deals, p.relocate_to, p.visa_support, p.recurs, p.status, p.equity_taken
       from programmes p
       left join funders f on f.id = p.funder_id
       left join lateral (select kind, value from contact_routes where funder_id = p.funder_id order by verified_at desc nulls last limit 1) r on true
       where ((p.status in ('open', 'upcoming') and (p.deadline is null or p.deadline >= current_date))
              -- A closed round that runs again is still worth getting ready for.
              or (p.status = 'closed' and p.recurs is not null))
         and coalesce(p.url, '') !~* '^https?://(www\\.)?google\\.[a-z.]+/(goto|url)\\?' -- only opens inside Google
         and (
           -- Needs a move: only for founders who'd move there.
           (cardinality(p.relocate_to) > 0 and ('ANY' = any($3::text[]) or p.relocate_to && $3::text[] or p.relocate_to && $1::text[]))
           or (cardinality(p.relocate_to) = 0 and (cardinality(p.invests_in) = 0 or p.invests_in && $1::text[]))
           or exists (select 1 from hits where entity_type = 'programme' and entity_id = p.id::text))
       union all
       select f.id::text, 'funder', f.name, null, f.category, f.summary, f.sectors, f.stages,
              f.cheque_min_gbp, f.cheque_max_gbp, null, null, f.website,
              r.kind, r.value, f.invests_in, f.trust_score, f.last_verified_at,
              ${DEALS_SQL("f.id")}, null::text[], null::boolean, null::text, f.status, null::boolean
       from funders f
       left join lateral (select kind, value from contact_routes where funder_id = f.id order by verified_at desc nulls last limit 1) r on true
       where f.status = 'active' and f.last_verified_at is not null
         and f.name !~* '^(the )?(angels?|business angels|angel investors|investors?|undisclosed( investors)?|others?|existing investors|various( investors)?|private investors)$'
         and (exists (select 1 from hits where entity_type = 'funder' and entity_id = f.id::text)
              or (not exists (select 1 from programmes p2 where p2.funder_id = f.id)
                  and (cardinality(f.invests_in) = 0 or f.invests_in && $1::text[])))
     ) x
     left join hits h on h.entity_type = x.type and h.entity_id = x.id
     left join pages pg on pg.url = x.url and x.type = 'programme'
     order by (h.entity_id is not null) desc, (x.category = any($4::text[])) desc, x.trust_score desc, x.last_verified_at desc nulls last
     limit 4000`,
    [places, workspaceId ?? null, moveCodesFor(intake), cleanPrefs(intake.prefs).likes.flatMap((l) => CATEGORIES_OF[l] ?? [])],
  );
  return pickCandidates(rows, intake);
}
