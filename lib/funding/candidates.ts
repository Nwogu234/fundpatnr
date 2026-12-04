/**
 * Loads real funding from the funding database as scout targets for one
 * founder, filtered by where they are and where they're registered. Scoring
 * stays in lib/matching.ts so real and demo targets rank the same way.
 */
import type { Queryable } from "./db";
import type { Channel, Intake, Target, TargetKind } from "../types";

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
];

export function placesFor(intake: Intake): string[] {
  const codes = new Set<string>(["GLOBAL"]);
  for (const [re, code, regions] of COUNTRIES) {
    if (re.test(intake.location ?? "")) { codes.add(code); regions.forEach((r) => codes.add(r)); }
  }
  if (intake.status === "uk_ltd") { codes.add("GB"); codes.add("EUROPE"); }
  return [...codes];
}

const KIND: Record<string, TargetKind> = {
  angel: "angel", angel_network: "angel", tax_relief_fund: "angel",
  vc: "micro_vc", corporate: "micro_vc", accelerator: "micro_vc",
  grant: "grant", prize: "grant", public_finance: "grant", alternative: "grant",
};

const STAGES_ALL: Target["stages"] = ["idea", "prototype", "live", "revenue"];
const STAGE_MAP: Record<string, Target["stages"]> = {
  idea: ["idea"], pre_seed: ["idea", "prototype"], seed: ["prototype", "live"], series_a: ["revenue"], growth: ["revenue"],
};

type Row = {
  id: string; type: "programme" | "funder"; name: string; org: string | null; category: string; summary: string | null;
  sectors: string[]; stages: string[]; min_gbp: string | null; max_gbp: string | null; deadline: string | null;
  rolling: boolean | null; url: string | null; last_verified_at: string | null; route_kind: string | null; route_value: string | null; invests_in: string[];
};

function toTarget(r: Row): Target {
  const stages = [...new Set(r.stages.flatMap((s) => STAGE_MAP[s] ?? []))];
  const contact = r.route_value ?? r.url ?? "";
  const channel: Channel = r.route_kind === "generic_email" || r.route_kind === "work_email" ? "Direct Cold Email" : "Application Portal";
  const timing = r.deadline ? `Closes ${new Date(r.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : r.rolling ? "Open all year" : "";
  return {
    id: `${r.type}-${r.id}`,
    kind: KIND[r.category] ?? "grant",
    name: r.name,
    org: r.org ?? "",
    chequeMin: Math.round(Number(r.min_gbp ?? 0)),
    chequeMax: Math.round(Number(r.max_gbp ?? r.min_gbp ?? 0)) || 250000,
    stages: stages.length ? stages : STAGES_ALL,
    sectors: r.sectors.length ? r.sectors : ["generalist"],
    requiresUkLtd: false,
    seis: r.category === "tax_relief_fund",
    channel,
    contact,
    thesis: r.summary ?? "",
    timing,
    illustrative: false,
    source: "live",
    ...(r.url ? { sourceUrl: r.url } : {}),
    ...(r.last_verified_at ? { checkedAt: new Date(r.last_verified_at).toISOString() } : {}),
  };
}

/** Up to 200 open programmes and active funders that accept founders from these places. */
export async function loadCandidates(q: Queryable, intake: Intake): Promise<Target[]> {
  const places = placesFor(intake);
  const { rows } = await q.query<Row>(
    `select * from (
       select p.id::text, 'programme' as type, p.title as name, f.name as org, p.category, p.summary, p.sectors, p.stages,
              p.amount_min_gbp as min_gbp, p.amount_max_gbp as max_gbp, p.deadline::text, p.rolling, p.url,
              r.kind as route_kind, r.value as route_value, p.invests_in, p.trust_score, p.last_verified_at
       from programmes p
       left join funders f on f.id = p.funder_id
       left join lateral (select kind, value from contact_routes where funder_id = p.funder_id order by verified_at desc nulls last limit 1) r on true
       where p.status in ('open', 'upcoming') and (p.deadline is null or p.deadline >= current_date)
         and (cardinality(p.invests_in) = 0 or p.invests_in && $1::text[])
       union all
       select f.id::text, 'funder', f.name, null, f.category, f.summary, f.sectors, f.stages,
              f.cheque_min_gbp, f.cheque_max_gbp, null, true, f.website,
              r.kind, r.value, f.invests_in, f.trust_score, f.last_verified_at
       from funders f
       left join lateral (select kind, value from contact_routes where funder_id = f.id order by verified_at desc nulls last limit 1) r on true
       where f.status = 'active' and f.last_verified_at is not null
         and not exists (select 1 from programmes p2 where p2.funder_id = f.id)
         and (cardinality(f.invests_in) = 0 or f.invests_in && $1::text[])
     ) x
     order by trust_score desc, last_verified_at desc nulls last
     limit 200`,
    [places],
  );
  return rows.map(toTarget);
}
