/**
 * A fixed test set for matching: very different founders, each ranked by Claude against the
 * real funding database, with pass criteria that catch the mistakes founders noticed
 * (investors shown as grants, money they can't take, every card at 97%, a score that
 * disagrees with its own reasons). Run through /api/dev/match-eval on a preview deployment.
 */
import { detectSectors } from "../briefing";
import { rankTargets } from "../matching";
import type { FounderValues, Intake, Target, ValueId } from "../types";
import { VALUES_FROM_FIT } from "../values";
import { loadCandidates, moveCodesFor, placesFor, wouldMoveFor } from "./candidates";
import type { Queryable } from "./db";
import { judgeAndRank } from "./judge";
import { applyValues, checkValues } from "./values";

export type EvalProfile = { id: string; title: string; intake: Intake; niche: string; story?: string; workspaceId?: string; values: FounderValues };

const intake = (x: Partial<Intake>): Intake => ({ founderName: "", companyName: "", building: "", stage: "", spend: "", status: "", location: "", ask: 50000, ...x });

export const EVAL_PROFILES: EvalProfile[] = [
  {
    id: "drone-hire", title: "UK drone-hire marketplace, sole trader",
    intake: intake({ companyName: "Hire a Drone", building: "Hire a Drone lets businesses post one brief and get quotes from licensed, insured local drone pilots for inspections and surveys.", stage: "prototype", status: "sole_trader", location: "United Kingdom", ask: 50000, spend: "A co-developer and marketing" }),
    values: { vision: "Nobody climbs a roof to inspect it any more, and small local drone operators get the work.", philosophy: "Get paying customers early, keep costs low and grow from revenue.", workStyle: "Full time, shipping every week, with a mentor who challenges me monthly.", beliefs: "Safety improves when local pilots are paid fairly, not when one firm owns the fleet.", outcomes: "500 inspections completed, 100 pilots earning and fewer falls from height." },
    niche: "UK B2B marketplace matching businesses with licensed, insured local drone pilots for roof, thermal, solar, construction and LiDAR inspections",
    workspaceId: "e9287d05-ef5f-4a1a-ab16-020bbefd0670",
  },
  {
    id: "us-saas", title: "US B2B SaaS, incorporated, live",
    intake: intake({ companyName: "Ledgerly", building: "Accounts-payable automation software for mid-size US construction firms; they pay a monthly subscription.", stage: "live", status: "global", location: "Austin, Texas, United States", ask: 250000, spend: "Two engineers and sales" }),
    values: { vision: "Construction firms close their books in a day and small subcontractors get paid on time.", philosophy: "Sell to a narrow market first, charge from day one, then raise to grow fast.", workStyle: "In person with customers on site; I want a hands-on investor who opens doors to contractors.", beliefs: "Construction isn't slow to adopt software, it's badly served by software made for offices.", outcomes: "50 paying contractors and one million dollars in annual recurring revenue." },
    niche: "vertical B2B SaaS for construction finance teams (accounts payable automation)",
  },
  {
    id: "ng-agritech", title: "Nigerian agritech, prototype",
    intake: intake({ companyName: "FarmLink", building: "An app that connects smallholder farmers in Kano to offtakers and gives them input credit, paid by a cut of each sale.", stage: "prototype", status: "global", location: "Kano, Nigeria", ask: 40000, spend: "Field agents and the credit pilot" }),
    values: { vision: "Smallholder farmers in northern Nigeria earn a stable living and hunger in the region falls.", philosophy: "Build with the farmers, prove it in one state, then expand.", workStyle: "In the field with farmers every week, with technical coaching from people who know agriculture.", beliefs: "Farmers repay credit reliably when they have a guaranteed buyer.", outcomes: "2,000 farmers raising their income by 30 percent, half of them women." },
    niche: "agritech marketplace and input finance for smallholder farmers in northern Nigeria",
  },
  {
    id: "sa-fintech", title: "Saudi fintech, idea stage",
    intake: intake({ companyName: "Sadad Kids", building: "A pocket-money card and app for Saudi families, so parents can give allowances and teach children to save.", stage: "idea", status: "global", location: "Riyadh, Saudi Arabia", ask: 150000, spend: "Licensing and the first app build" }),
    values: { vision: "Every Saudi child grows up knowing how to save and manage money.", philosophy: "Earn trust and licences first, then scale nationally.", workStyle: "Full time in Riyadh, working closely with regulators and banks.", beliefs: "Families want to teach money habits together, not hand children an app.", outcomes: "Licence granted, 10,000 families active and a measurable rise in children's savings." },
    niche: "consumer fintech: kids' debit card and family money app in Saudi Arabia",
  },
  {
    id: "uk-medtech", title: "UK health hardware, Ltd, prototype",
    intake: intake({ companyName: "BreathCheck", building: "A handheld breath sensor that warns of asthma flare-ups, sold to NHS clinics and later to patients.", stage: "prototype", status: "uk_ltd", location: "Manchester, United Kingdom", ask: 100000, spend: "Clinical validation study and device manufacture" }),
    values: { vision: "Asthma attacks are caught days early and nobody dies of one in the UK.", philosophy: "Prove it clinically before selling it; evidence beats speed.", workStyle: "With clinicians and patients in the room from the start, and open about failed tests.", beliefs: "Patients will monitor themselves if the device takes ten seconds and the result means something.", outcomes: "A completed clinical validation study, two NHS sites using it and fewer emergency admissions." },
    niche: "medical device hardware: handheld breath sensor for asthma monitoring",
  },
  {
    id: "uk-idea", title: "UK edtech idea, not yet a company",
    intake: intake({ companyName: "Tutorly", building: "A peer tutoring app where sixth-formers tutor younger students at their school, paid for by parents.", stage: "idea", status: "pre_inc", location: "Leeds, United Kingdom", ask: 25000, spend: "Building the first version" }),
    values: { vision: "Any pupil can get tutoring, whatever their parents earn.", philosophy: "Start in one school, learn, and grow by word of mouth.", workStyle: "Alongside my studies at first, with a mentor from education.", beliefs: "Pupils learn better from someone two years older than from an expert.", outcomes: "Three schools, 200 pupils tutored and better maths grades." },
    niche: "consumer edtech: peer-to-peer tutoring app for UK secondary schools",
  },
  {
    id: "uk-mover", title: "UK software startup, sole trader, would move abroad",
    intake: intake({ companyName: "Shiftwise", building: "Scheduling software for small care homes, so managers can fill shifts in minutes; care homes pay a monthly fee.", stage: "prototype", status: "sole_trader", location: "Birmingham, United Kingdom", ask: 60000, spend: "Finishing the product and a pilot with 5 care homes", moveTo: "Europe or Latin America" }),
    values: { vision: "Care workers have predictable hours and stay in the job, so residents see familiar faces.", philosophy: "Small team, profitable early, steady growth.", workStyle: "Full time, happy to move and join a cohort in person with other founders.", beliefs: "Care homes don't have a recruitment problem, they have a rota problem.", outcomes: "Five care homes paying, agency spend cut by a third and staff turnover down." },
    niche: "B2B SaaS: staff scheduling for small care homes",
  },
  {
    id: "uk-food", title: "UK food business, sole trader, already selling",
    intake: intake({ companyName: "Auntie's Pepper", building: "Small-batch West African pepper sauces made in Leicester, sold at markets and to independent shops.", stage: "revenue", status: "sole_trader", location: "Leicester, United Kingdom", ask: 20000, spend: "A shared commercial kitchen, bottling equipment and food safety certification" }),
    values: { vision: "West African food sits on every British high street, made by people who grew up with it.", philosophy: "Grow from sales, stay independent and never cut the quality of the ingredients.", workStyle: "In the kitchen every day, with advice from someone who has got a food product into shops.", beliefs: "Small local producers keep a high street alive better than big brands do.", outcomes: "Forty shops stocking us, three local jobs and less food thrown away." },
    niche: "small-batch West African pepper sauces for UK independent shops and food markets",
  },
  {
    id: "us-sports", title: "US youth sports gym, idea stage, not tech",
    intake: intake({ companyName: "Corner Boxing", building: "A boxing gym in Detroit for teenagers, paid for by adult memberships in the evenings.", stage: "idea", status: "pre_inc", location: "Detroit, Michigan, United States", ask: 45000, spend: "Rent deposit, a ring, equipment and insurance" }),
    values: { vision: "Every teenager in the neighbourhood has a safe place to go after school.", philosophy: "Adult memberships pay the bills so teenagers train free and we don't depend on donations.", workStyle: "On the gym floor every evening, working with local schools and coaches.", beliefs: "Sport teaches discipline better than any classroom programme.", outcomes: "150 teenagers training weekly, better school attendance and four paid coaching jobs." },
    niche: "neighbourhood boxing gym and youth sport programme in Detroit",
  },
];

/**
 * The opposite kind of founder, run against the same funders. If values matching only flatters,
 * this one scores as well as the real founder, and the check below fails.
 */
const OPPOSITE: FounderValues = {
  vision: "I own the whole market and nobody else can compete in it.",
  philosophy: "Grow as fast as possible at a loss, sell the company within two years and move on.",
  workStyle: "Part time and remote, with no reporting, no mentoring and no programmes to attend.",
  beliefs: "Social and environmental impact is a distraction from making money.",
  outcomes: "The highest possible sale price for me, with as few staff as possible.",
};

const INVESTOR_CATEGORIES = new Set(["vc", "angel", "angel_network", "corporate", "accelerator"]);
const SAYS_WEAK = /\b(loose|weak|poor|not a (good |strong )?fit|doesn'?t fit|unlikely|mismatch|only the words|keyword|off[- ]target|different (business|model))/i;
const SAYS_STRONG = /\b(strong fit|great fit|ideal|perfect fit|excellent fit)\b/i;

export type Check = { name: string; pass: boolean; detail: string };
export type EvalResult = {
  profile: string; title: string; candidates: number; judged: number; ruledOut: number; strong: number; ms: number;
  before: { name: string; label: string; match: number }[];
  after: { name: string; label: string; match: number; eligible?: string; why: string }[];
  /** What sharing values changed, and the evidence for it. */
  values: { compared: number; waiting: number; oppositeWaiting: number; statedByFunders: string; moved: string[]; details: string[]; opposite: string };
  /** Everything Claude judged, best first, for reading the reasons. */
  judgedAll: string[];
  checks: Check[]; pass: boolean;
};

function checks(p: EvalProfile, top: Target[], all: Target[]): Check[] {
  const places = new Set(placesFor(p.intake));
  const cantTakeEquity = p.intake.status === "sole_trader" || p.intake.status === "pre_inc";
  const out: Check[] = [];
  const unjudged = top.filter((t) => !t.judged);
  out.push({ name: "Top 10 all judged by Claude", pass: !unjudged.length, detail: unjudged.map((t) => t.name).join(", ") || "ok" });
  const wrongType = top.filter((t) => t.label === "Grant" && (INVESTOR_CATEGORIES.has(t.category ?? "") || (t.id.startsWith("funder-") && t.category === "public_finance")));
  out.push({ name: "No investor shown as a grant", pass: !wrongType.length, detail: wrongType.map((t) => t.name).join(", ") || "ok" });
  const badEligible = cantTakeEquity ? top.filter((t) => t.kind !== "grant" && t.eligible === "yes" && t.label !== "Accelerator") : [];
  out.push({ name: "Equity needs a company first", pass: !badEligible.length, detail: badEligible.map((t) => t.name).join(", ") || (cantTakeEquity ? "ok" : "n/a (already a company)") });
  const move = moveCodesFor(p.intake);
  // Programmes that need a move fit only founders who said they'd move there.
  const wrongPlace = top.filter((t) => t.relocateTo?.length
    ? !wouldMoveFor(move, t.relocateTo) && !t.relocateTo.some((x) => places.has(x))
    : t.places?.length && !t.places.some((x) => places.has(x)));
  out.push({ name: "Nothing from places that don't fund them", pass: !wrongPlace.length, detail: wrongPlace.map((t) => `${t.name} (${t.places!.join(",")})`).join(", ") || "ok" });
  const scores = all.filter((t) => t.judged).slice(0, 20).map((t) => t.match ?? 0);
  const spread = scores.length ? Math.max(...scores) - Math.min(...scores) : 0;
  const commonest = Math.max(0, ...Object.values(scores.reduce<Record<number, number>>((m, s) => ((m[s] = (m[s] ?? 0) + 1), m), {})));
  // Either the scores discriminate, or nothing in the database fits and every score honestly says so.
  const allWeak = scores.length > 0 && Math.max(...scores) < 40;
  out.push({ name: "Scores spread out (or all honestly weak)", pass: scores.length < 5 || allWeak || (spread >= 20 && commonest <= scores.length / 2), detail: `top ${scores.length}: ${Math.min(...scores)} to ${Math.max(...scores)}, most common score used ${commonest} times${allWeak ? "; nothing in the database fits yet" : ""}` });
  const names = top.map((t) => t.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/s\b/g, "").trim());
  const dupes = names.filter((n, i) => names.indexOf(n) !== i);
  out.push({ name: "No duplicates in the top 10", pass: !dupes.length, detail: dupes.join(", ") || "ok" });
  const disagree = all.filter((t) => t.judged && (((t.match ?? 0) >= 65 && SAYS_WEAK.test(t.fitNotes?.[0] ?? "")) || ((t.match ?? 0) < 40 && SAYS_STRONG.test(t.fitNotes?.[0] ?? ""))));
  out.push({ name: "Score agrees with the reasons", pass: !disagree.length, detail: disagree.map((t) => `${t.name} ${t.match}%: ${t.fitNotes?.[0]}`).join(" | ") || "ok" });
  return out;
}

const NO_VALUE_WORDS = /\b(christian|muslim|islamic|jewish|hindu|religio\w*|church|conservative|democrat|republican|labour party|political part\w*|sexual\w*|ethnicit\w*)\b/i;

function valueChecks(before: Target[], after: Target[], opposite: Target[], comparedBoth: Set<string>): Check[] {
  const was = new Map(before.map((t) => [t.id, t.match ?? 0]));
  const out: Check[] = [];
  const bad = after.flatMap((t) => (t.values?.dims ?? []).filter((d) => d.verdict !== "unknown" && (!d.quote || !d.url)).map((d) => `${t.name}: ${d.id}`));
  out.push({ name: "Every shared value has the funder's own words", pass: !bad.length, detail: bad.join(", ") || "ok" });
  const rescued = after.filter((t) => { const f = was.get(t.id) ?? 0; const m = t.match ?? 0; return m > f && (f < VALUES_FROM_FIT || (f < 65 && m >= 65) || !t.judged); });
  out.push({ name: "Values never rescue a poor fit", pass: !rescued.length && after.length === before.length, detail: rescued.map((t) => `${t.name} ${was.get(t.id)} to ${t.match}`).join(", ") || "ok" });
  const personal = after.flatMap((t) => (t.values?.dims ?? []).filter((d) => NO_VALUE_WORDS.test(`${d.note} ${d.quote ?? ""}`)).map((d) => `${t.name}: ${d.note}`));
  out.push({ name: "No religion, politics or private traits", pass: !personal.length, detail: personal.join(" | ") || "ok" });
  // Only funders compared for both founders count, so a slow page can't tilt the result.
  const lift = (list: Target[]) => list.filter((t) => comparedBoth.has(t.id)).reduce((n, t) => n + (t.match ?? 0) - (was.get(t.id) ?? 0), 0);
  const mine = lift(after), theirs = lift(opposite);
  const known = after.some((t) => comparedBoth.has(t.id) && t.values && t.values.unknown < t.values.dims.length);
  out.push({ name: "An opposite founder scores lower on values", pass: !known || mine > theirs, detail: known ? `this founder ${mine >= 0 ? "+" : ""}${mine}, opposite ${theirs >= 0 ? "+" : ""}${theirs}, over ${comparedBoth.size} funders` : "not tested: nothing could be compared" });
  return out;
}

export async function runEval(q: Queryable, p: EvalProfile, timeoutMs: number): Promise<EvalResult> {
  const started = Date.now();
  const tags = detectSectors(p.intake.building).filter((t) => t !== "generalist");
  const pool = await loadCandidates(q, p.intake, p.workspaceId);
  const ranked = rankTargets(pool, p.intake, undefined, undefined, tags);
  const outcome = await judgeAndRank(q, {
    workspaceId: p.workspaceId ?? "00000000-0000-0000-0000-000000000000", profileKey: `eval:${p.id}`, intake: p.intake,
    niche: p.niche, story: p.story ?? "", allowAi: true, timeoutMs, dryRun: true,
  }, ranked);
  // The practical checks run on the list as founders will see it, after values have moved it.
  const vOpts = { workspaceId: "", intake: p.intake, dryRun: true };
  const mine = await checkValues(q, { ...vOpts, values: p.values }, outcome.results, 60_000);
  const opp = await checkValues(q, { ...vOpts, values: OPPOSITE }, outcome.results, 35_000);
  const results = applyValues(outcome.results, mine.checks);
  const opposite = applyValues(outcome.results, opp.checks);
  const both = new Set([...mine.checks.keys()].filter((id) => opp.checks.has(id)));
  const top = results.slice(0, 10);
  const c = [...checks(p, top, results), ...valueChecks(outcome.results, results, opposite, both)];
  const compared = results.filter((t) => t.values);
  const stated = (id: ValueId) => [...mine.statements.values()].filter((s) => s[id]).length;
  return {
    profile: p.id, title: p.title, candidates: pool.length, judged: outcome.judged, ruledOut: outcome.ruledOut, strong: outcome.strong, ms: Date.now() - started,
    before: ranked.slice(0, 5).map((t) => ({ name: t.name, label: t.label ?? t.kind, match: t.match ?? 0 })),
    after: top.map((t) => ({ name: t.name, label: t.label ?? t.kind, match: t.match ?? 0, eligible: t.eligible, why: t.fitNotes?.[0] ?? "" })),
    values: {
      compared: mine.checks.size, waiting: mine.waiting, oppositeWaiting: opp.waiting,
      statedByFunders: `of ${mine.statements.size} funders read: ${(["vision", "philosophy", "workStyle", "beliefs", "outcomes"] as const).map((id) => `${id} ${stated(id)}`).join(", ")}`,
      moved: compared.filter((t) => t.match !== t.values!.fit).map((t) => `${t.name}: ${t.values!.fit} to ${t.match}`),
      details: compared.flatMap((t) => t.values!.dims.filter((d) => d.verdict !== "unknown").map((d) => `${t.name} | ${d.id} | ${d.verdict} | ${d.note} | "${d.quote}" | ${d.url}`)),
      opposite: opposite.filter((t) => t.values).map((t) => `${t.name}: ${t.values!.fit} to ${t.match}`).join("; "),
    },
    judgedAll: results.filter((t) => t.judged).map((t) => `${t.match} ${t.name} [${t.label}${t.eligible === "after_incorporating" ? ", needs company" : ""}]: ${t.fitNotes?.[0] ?? ""}`),
    checks: c, pass: c.every((x) => x.pass),
  };
}
