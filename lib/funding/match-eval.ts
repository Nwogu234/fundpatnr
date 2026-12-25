/**
 * A fixed test set for matching: very different founders, each ranked by Claude against the
 * real funding database, with pass criteria that catch the mistakes founders noticed
 * (investors shown as grants, money they can't take, every card at 97%, a score that
 * disagrees with its own reasons). Run through /api/dev/match-eval on a preview deployment.
 */
import { detectSectors } from "../briefing";
import { rankTargets } from "../matching";
import type { Intake, Target } from "../types";
import { loadCandidates, moveCodesFor, placesFor, wouldMoveFor } from "./candidates";
import type { Queryable } from "./db";
import { extractPage } from "./extract";
import { judgeAndRank } from "./judge";
import { cachedSearch, pickPages, planHunt, planQuick, QUICK_PAGES } from "./live-scout";
import { readPage } from "./reader";

export type EvalProfile = { id: string; title: string; intake: Intake; niche: string; story?: string; workspaceId?: string };

const intake = (x: Partial<Intake>): Intake => ({ founderName: "", companyName: "", building: "", stage: "", spend: "", status: "", location: "", ask: 50000, ...x });

export const EVAL_PROFILES: EvalProfile[] = [
  {
    id: "drone-hire", title: "UK drone-hire marketplace, sole trader",
    intake: intake({ companyName: "Hire a Drone", building: "Hire a Drone lets businesses post one brief and get quotes from licensed, insured local drone pilots for inspections and surveys.", stage: "prototype", status: "sole_trader", location: "United Kingdom", ask: 50000, spend: "A co-developer and marketing" }),
    niche: "UK B2B marketplace matching businesses with licensed, insured local drone pilots for roof, thermal, solar, construction and LiDAR inspections",
    workspaceId: "e9287d05-ef5f-4a1a-ab16-020bbefd0670",
  },
  {
    id: "us-saas", title: "US B2B SaaS, incorporated, live",
    intake: intake({ companyName: "Ledgerly", building: "Accounts-payable automation software for mid-size US construction firms; they pay a monthly subscription.", stage: "live", status: "global", location: "Austin, Texas, United States", ask: 250000, spend: "Two engineers and sales" }),
    niche: "vertical B2B SaaS for construction finance teams (accounts payable automation)",
  },
  {
    id: "ng-agritech", title: "Nigerian agritech, prototype",
    intake: intake({ companyName: "FarmLink", building: "An app that connects smallholder farmers in Kano to offtakers and gives them input credit, paid by a cut of each sale.", stage: "prototype", status: "global", location: "Kano, Nigeria", ask: 40000, spend: "Field agents and the credit pilot" }),
    niche: "agritech marketplace and input finance for smallholder farmers in northern Nigeria",
  },
  {
    id: "sa-fintech", title: "Saudi fintech, idea stage",
    intake: intake({ companyName: "Sadad Kids", building: "A pocket-money card and app for Saudi families, so parents can give allowances and teach children to save.", stage: "idea", status: "global", location: "Riyadh, Saudi Arabia", ask: 150000, spend: "Licensing and the first app build" }),
    niche: "consumer fintech: kids' debit card and family money app in Saudi Arabia",
  },
  {
    id: "uk-medtech", title: "UK health hardware, Ltd, prototype",
    intake: intake({ companyName: "BreathCheck", building: "A handheld breath sensor that warns of asthma flare-ups, sold to NHS clinics and later to patients.", stage: "prototype", status: "uk_ltd", location: "Manchester, United Kingdom", ask: 100000, spend: "Clinical validation study and device manufacture" }),
    niche: "medical device hardware: handheld breath sensor for asthma monitoring",
  },
  {
    id: "uk-idea", title: "UK edtech idea, not yet a company",
    intake: intake({ companyName: "Tutorly", building: "A peer tutoring app where sixth-formers tutor younger students at their school, paid for by parents.", stage: "idea", status: "pre_inc", location: "Leeds, United Kingdom", ask: 25000, spend: "Building the first version" }),
    niche: "consumer edtech: peer-to-peer tutoring app for UK secondary schools",
  },
  {
    id: "uk-mover", title: "UK software startup, sole trader, would move abroad",
    intake: intake({ companyName: "Shiftwise", building: "Scheduling software for small care homes, so managers can fill shifts in minutes; care homes pay a monthly fee.", stage: "prototype", status: "sole_trader", location: "Birmingham, United Kingdom", ask: 60000, spend: "Finishing the product and a pilot with 5 care homes", moveTo: "Europe or Latin America" }),
    niche: "B2B SaaS: staff scheduling for small care homes",
  },
  {
    id: "uk-bakery", title: "UK sourdough bakery, Ltd, selling",
    intake: intake({ companyName: "Crumb & Co", building: "A neighbourhood sourdough bakery that sells bread and cakes from a small shop and supplies local cafes.", stage: "revenue", status: "uk_ltd", location: "Sheffield, United Kingdom", ask: 25000, spend: "A second oven and an apprentice baker" }),
    niche: "independent sourdough bakery with a shop, supplying local cafes",
  },
  {
    id: "ng-sport", title: "Nigerian girls' football academy, live",
    intake: intake({ companyName: "Bright Boots", building: "A football academy in Lagos that trains girls aged 8 to 16, paid for by monthly fees and local sponsors.", stage: "live", status: "global", location: "Lagos, Nigeria", ask: 30000, spend: "A pitch lease, coaches and kit" }),
    niche: "grassroots sports business: girls' football academy in Lagos funded by fees and sponsors",
  },
];

const INVESTOR_CATEGORIES = new Set(["vc", "angel", "angel_network", "corporate", "accelerator"]);
const SAYS_WEAK = /\b(loose|weak|poor|not a (good |strong )?fit|doesn'?t fit|unlikely|mismatch|only the words|keyword|off[- ]target|different (business|model))/i;
const SAYS_STRONG = /\b(strong fit|great fit|ideal|perfect fit|excellent fit)\b/i;

export type Check = { name: string; pass: boolean; detail: string };
export type EvalResult = {
  profile: string; title: string; candidates: number; judged: number; ruledOut: number; strong: number; ms: number;
  before: { name: string; label: string; match: number }[];
  after: { name: string; label: string; match: number; eligible?: string; why: string }[];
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

export async function runEval(q: Queryable, p: EvalProfile, timeoutMs: number): Promise<EvalResult> {
  const started = Date.now();
  const tags = detectSectors(p.intake.building).filter((t) => t !== "generalist");
  const pool = await loadCandidates(q, p.intake, p.workspaceId);
  const ranked = rankTargets(pool, p.intake, undefined, undefined, tags);
  const outcome = await judgeAndRank(q, {
    workspaceId: p.workspaceId ?? "00000000-0000-0000-0000-000000000000", profileKey: `eval:${p.id}`, intake: p.intake,
    niche: p.niche, story: p.story ?? "", allowAi: true, timeoutMs, dryRun: true,
  }, ranked);
  const top = outcome.results.slice(0, 10);
  const c = checks(p, top, outcome.results);
  return {
    profile: p.id, title: p.title, candidates: pool.length, judged: outcome.judged, ruledOut: outcome.ruledOut, strong: outcome.strong, ms: Date.now() - started,
    before: ranked.slice(0, 5).map((t) => ({ name: t.name, label: t.label ?? t.kind, match: t.match ?? 0 })),
    after: top.map((t) => ({ name: t.name, label: t.label ?? t.kind, match: t.match ?? 0, eligible: t.eligible, why: t.fitNotes?.[0] ?? "" })),
    judgedAll: outcome.results.filter((t) => t.judged).map((t) => `${t.match} ${t.name} [${t.label}${t.eligible === "after_incorporating" ? ", needs company" : ""}]: ${t.fitNotes?.[0] ?? ""}`),
    checks: c, pass: c.every((x) => x.pass),
  };
}

/**
 * Times the quick first look for one profile with real searches, pages and Claude, and shows what
 * a founder would see first. Offers aren't saved; the searches are, as any search is.
 */
export async function runQuickEval(q: Queryable, p: EvalProfile) {
  const started = Date.now();
  const plan = await planQuick(p.intake);
  const plannedMs = Date.now() - started;
  const searched = await Promise.all(plan.searches.map(async (s) => ({ s, r: await cachedSearch(q, s) })));
  const searchedMs = Date.now() - started;
  const urls = [...new Set(searched.flatMap(({ r }) => pickPages(r.hits, QUICK_PAGES)))];
  const stopAt = Date.now() + 14_000 - (searchedMs - plannedMs);
  const pages = await Promise.all(urls.map((url) => Promise.race([
    (async () => {
      const page = await readPage(q, url).catch(() => null);
      if (!page) return { url, offers: [] as Target[], note: "couldn't be fetched" };
      const found = await extractPage(url, page.text).catch((e: Error) => e);
      if (found instanceof Error) return { url, offers: [] as Target[], note: found.message };
      const offers = found.offers.filter((o) => o.open_to_startups !== false && o.kind === "programme" && (!o.deadline || o.deadline >= new Date().toISOString().slice(0, 10))).map((o, i): Target => ({
        id: `quick-${url}-${i}`, kind: "grant", label: o.category, category: o.category, places: o.countries, name: o.name, org: o.funder_name ?? "",
        chequeMin: o.amount_min ?? 0, chequeMax: o.amount_max ?? 0, stages: ["idea", "prototype", "live", "revenue"], sectors: o.sectors.length ? o.sectors : ["generalist"],
        requiresUkLtd: false, seis: false, channel: "Application Portal", contact: url, thesis: `${o.summary} ${o.who_can_apply ?? ""}`, timing: o.deadline ? `Closes ${o.deadline}` : "",
        illustrative: false, source: "live", sourceUrl: url, foundForYou: true,
      }));
      return { url, offers, note: `${found.offers.length} offers, ${offers.length} open now to a business like this` };
    })(),
    new Promise<{ url: string; offers: Target[]; note: string }>((r) => setTimeout(() => r({ url, offers: [], note: "too slow, left out" }), Math.max(0, stopAt - Date.now()))),
  ])));
  const readMs = Date.now() - started;
  const outcome = await judgeAndRank(q, {
    workspaceId: "00000000-0000-0000-0000-000000000000", profileKey: `eval:${p.id}`, intake: p.intake, niche: null, story: "", allowAi: true, timeoutMs: 25_000, dryRun: true, screen: false,
  }, pages.flatMap((x) => x.offers).slice(0, 20));
  return {
    profile: p.id, title: p.title, kind: plan.kind, tags: plan.tags, searches: searched.map(({ s, r }) => ({ query: s.query, hits: r.hits.length, saved: !!r.cached, error: r.error })),
    pages: pages.map((x) => ({ url: x.url, note: x.note })),
    shownFirst: outcome.results.filter((t) => t.judged && (t.match ?? 0) >= 40).slice(0, 5).map((t) => ({ name: t.name, org: t.org, label: t.label, match: t.match, eligible: t.eligible, why: t.fitNotes?.[0], timing: t.timing, url: t.sourceUrl })),
    ms: { planned: plannedMs, searched: searchedMs, read: readMs, total: Date.now() - started },
  };
}

/** The full search plan Claude writes for one profile. Runs none of it. */
export async function runPlanEval(p: EvalProfile) {
  const started = Date.now();
  const plan = await planHunt(p.intake, p.story ?? "");
  return { profile: p.id, niche: plan.niche, tags: plan.tags, ms: Date.now() - started, searches: plan.searches.map((s) => `${s.lane}: ${s.query}`) };
}
