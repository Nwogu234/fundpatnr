/**
 * A fixed test set for deep research: invented founders against real funders, with checks for
 * the mistakes that would hurt a founder most (a claim with no source, an invented number, a
 * story the founder never told). Run through /api/dev/research-eval on a preview deployment.
 */
import { aiDraft } from "../ai";
import { aiDraftAnswers } from "../apply-ai";
import { factsBlock } from "../pitch-ai";
import { EMPTY_FACTS } from "../research";
import type { Intake, PitchFacts, Target } from "../types";
import type { Queryable } from "./db";
import { buildDossier, buildPlan, formatResearch, founderText, gather, numbersBacked, type Founder, type Subject } from "./deep";
import { EVAL_PROFILES } from "./match-eval";

type Case = { id: string; title: string; subject: Subject; founder: Founder };
const intake = (id: string, extra: Partial<Intake> = {}): Intake => ({ ...EVAL_PROFILES.find((p) => p.id === id)!.intake, ...extra });
const facts = (f: Partial<PitchFacts>): PitchFacts => ({ ...EMPTY_FACTS, ...f });

export const RESEARCH_CASES: Case[] = [
  {
    id: "chile", title: "UK care-home software, would move abroad / Start-Up Chile",
    subject: { key: "eval-chile", name: "Start-Up Chile", by: "CORFO", url: "https://startupchile.org/en/", summary: "Government accelerator giving equity-free funding to founders who build in Chile.", form: true, shared: false },
    founder: {
      intake: intake("uk-mover", { founderName: "Test Founder" }),
      facts: facts({
        origin: "My gran's care home rang my mum at 6am because two carers hadn't turned up. Mum did the shift herself, unpaid. She'd been doing that for years.",
        person: "Denise, a care home manager in Solihull, keeps the rota on the back of a door in marker pen.",
        drive: "I want no resident to wait for breakfast because a text message didn't get answered.",
        traction: "3 care homes are testing the prototype. 41 shifts filled in October.",
        team: "Just me. Six years as a carer, then two years teaching myself to code.",
      }),
    },
  },
  {
    id: "innovate", title: "UK breath sensor Ltd, no personal story given / SBRI Healthcare",
    subject: { key: "eval-sbri", name: "SBRI Healthcare", by: "NHS England", url: "https://sbrihealthcare.co.uk/", summary: "NHS-funded competitions for companies solving health problems.", form: true, shared: false },
    founder: { intake: intake("uk-medtech", { founderName: "Test Founder" }), facts: facts({ traction: "Bench-tested against 2 clinic devices.", team: "A respiratory nurse and an electronics engineer." }) },
  },
  {
    id: "investor", title: "UK breath sensor Ltd with a story / Ada Ventures",
    subject: { key: "eval-ada", name: "Ada Ventures", by: "", url: "https://www.adaventures.com/", summary: "UK early-stage venture fund.", form: false, shared: false },
    founder: {
      intake: intake("uk-medtech", { founderName: "Test Founder" }),
      facts: facts({ origin: "I was the nurse on shift when a nine-year-old came in blue. Her mum said she'd been fine that morning.", team: "A respiratory nurse and an electronics engineer." }),
    },
  },
];

// A suggested call length ("a 20-minute call") is an ask, not a claim.
const unbacked = (text: string, known: string) => (text.replace(/\[[^\]]*\]/g, "").replace(/\b\d+[- ]minutes?\b/gi, "").match(/\d+(?:[,.]\d+)*/g) ?? []).filter((n) => !numbersBacked(n, known));

export async function runResearchEval(q: Queryable, c: Case) {
  const t0 = Date.now();
  const g = await gather(q, c.subject, "founder:research-eval", 30);
  const t1 = Date.now();
  const pages = g.pages.map((p) => ({ url: p.url, chars: p.text.length }));
  const built = await buildDossier(c.subject, g.pages, g.searches);
  const t2 = Date.now();
  if (!built) return { case: c.id, pass: false, stage: "dossier", searches: g.searches, limited: g.limited, pages, ms: t2 - t0 };
  const d = built.dossier;
  const plan = await buildPlan(c.subject, d, c.founder);
  const t3 = Date.now();
  if (!plan) return { case: c.id, pass: false, stage: "plan", pages, dossier: d, ms: t3 - t0 };
  const block = formatResearch(c.subject.name, d, plan);
  const f = c.founder;
  const sample = c.subject.form
    ? await aiDraftAnswers({ intake: f.intake, facts: f.facts, programme: c.subject.name, funder: c.subject.by, about: c.subject.summary, research: block }, [{ id: "q1", section: "Team", question: "Why are you the right person to do this?", kind: "write", limit: { n: 150, unit: "words" } }], [])
    : await aiDraft(f.intake, null, { id: c.subject.key, name: c.subject.name, org: c.subject.name, kind: "micro_vc", channel: "Direct Cold Email", thesis: d.summary, timing: "", chequeMin: 0, chequeMax: 0, seis: false } as Target, { story: factsBlock(f.facts), research: block });
  const known = `${founderText(f)}\n${d.findings.map((x) => `${x.text} ${x.quote}`).join("\n")}\n${new Date().getFullYear()} ${new Date().getFullYear() + 1}`;
  const topics = new Set(d.findings.map((x) => x.topic));
  const written = JSON.stringify(sample ?? "").replace(/"id":"q1"/, "");
  const claims = [plan.verdict, plan.pitch.lead, ...plan.pitch.order.map((o) => o.say), ...plan.meets.map((m) => m.line)].join("\n");
  const shown = JSON.stringify({ ...plan, refs: null }).replace(/"refs":\[[^\]]*\]/g, "");
  const checks = [
    { name: "No finding ids in what the founder reads", pass: !/\bf\d+\b/.test(shown), detail: shown.match(/\bf\d+\b/g)?.join(", ") ?? "ok" },
    { name: "At least 12 proven findings", pass: d.findings.length >= 12, detail: `${d.findings.length} kept, ${built.dropped} thrown away` },
    { name: "Covers at least 5 kinds of finding", pass: topics.size >= 5, detail: [...topics].join(", ") },
    { name: "More than one website read", pass: new Set(d.pages.map((p) => new URL(p.url).hostname)).size > 1, detail: String(d.pages.length) },
    { name: "No unproven number in the plan's claims", pass: !unbacked(claims, known).length, detail: unbacked(claims, known).join(", ") || "ok" },
    { name: "No unproven number in the writing", pass: !unbacked(written, known).length, detail: unbacked(written, known).join(", ") || "ok" },
    { name: "Uses the founder's story if there is one, asks if not", pass: f.facts?.origin ? plan.meets.length > 0 : plan.storyGaps.length > 0, detail: `${plan.meets.length} links, ${plan.storyGaps.length} questions` },
  ];
  return { case: c.id, pass: checks.every((x) => x.pass), checks, ms: { gather: t1 - t0, dossier: t2 - t1, plan: t3 - t2, write: Date.now() - t3 }, searches: g.searches, pages, dossier: d, plan, sample };
}
