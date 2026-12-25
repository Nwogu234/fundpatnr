import { isApplication } from "./reach";
import type { PitchFacts, Target } from "./types";

/**
 * Deep research on one funder, shared by the browser and the server.
 *
 * Volume belongs in Funding matches; depth goes to a founder's few best matches. For each one,
 * FundPatnr reads the funder's own pages and what others have written, keeps only facts it
 * can point to word for word, then works out where the founder's true story meets what
 * that funder demonstrably cares about. The result feeds the message, the application
 * and the deck.
 */

/** Funders a founder can have researched in the last 30 days. Change the numbers here and nowhere else. */
export const RESEARCH_LIMITS = { free: 0, pro: 10 } as const;
/** How many times one funder's plan can be reworked as the founder's story grows. */
export const MAX_REWORKS = 5;
/** Facts about a funder are read again after this long. */
export const RESEARCH_FRESH_DAYS = 30;

export const EMPTY_FACTS: PitchFacts = {
  origin: "", person: "", drive: "",
  problem: "", solution: "", traction: "", team: "", market: "", model: "", competition: "", whyNow: "", milestone: "", notes: "",
};

/** The part of the founder's story only they can tell. Used only in what's written for them. */
export const STORY_FIELDS = [
  { key: "origin", label: "Why did you start this business?", hint: "Tell me what happened that made you want to fix this problem. I use it to explain to funders why you're the one doing this.", example: "My gran's care home rang my mum at 6am because two carers hadn't turned up. Mum did the shift herself." },
  { key: "person", label: "Who have you met that has the problem your business solves?", hint: "Describe one real person and what you saw or what they told you. It shows funders the problem is real. A first name or job title is enough.", example: "Denise manages a care home. She keeps the staff rota on the back of a door in marker pen." },
  { key: "drive", label: "If your business succeeds, what gets better for your customers?", hint: "Say what would be different in their day, and why that matters to you. I use it to show funders what their money would do.", example: "Managers would fill a missing shift in minutes, not hours on the phone. I was a carer for six years, so I know what those mornings are like." },
] as const satisfies readonly { key: keyof PitchFacts; label: string; hint: string; example: string }[];
export type StoryKey = (typeof STORY_FIELDS)[number]["key"];
export const STORY_KEYS = STORY_FIELDS.map((f) => f.key) as readonly StoryKey[];

export const hasStory = (f?: Partial<PitchFacts>) => STORY_KEYS.some((k) => (f?.[k] ?? "").trim().length > 20);

/** Changes when the founder's facts change, so an older plan can offer to catch up. */
export function factsVersion(f?: Partial<PitchFacts>): string {
  const s = (Object.keys(EMPTY_FACTS) as (keyof PitchFacts)[]).map((k) => (f?.[k] ?? "").trim()).join("\u0001");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** For any question Claude writes for a founder to answer. */
export const PLAIN_QUESTIONS = `Every question must make sense to someone who reads only that question. Name the thing you're asking about (the business, the customer, the funder, the product) instead of "it" or "this". Ask for one concrete thing: something that happened, a number, a name. No open-ended or abstract questions such as "what looks different in 10 years?". Everyday words, no slogans.`;

/** How feeling gets into anything Claude writes for a founder. */
export const STORY_RULES = `Feeling and purpose:
- Feeling comes from what really happened to this founder, told plainly: a real moment, a real person, what it cost. Use their own words where you can.
- Show it, never announce it: no "I'm passionate about", "it's my dream", "deeply committed". One true detail does more than three adjectives.
- Use the personal part once, where it earns its place (usually the opening, or the answer about why them), then get on with the facts.
- Never invent or embellish a moment, a person or an emotion. Their words are the limit: don't add what someone felt, saw or knew, what caused it, that a team member was there, or that they're ready to do something they haven't said they'll do. Leave it out, or put a [bracket] for them to fill. If the founder hasn't shared one, write it well without one.`;

export type FindingTopic = "history" | "money" | "winner" | "scoring" | "values" | "person" | "meet" | "timing" | "avoid";

/** One thing we know about a funder, with the exact words on the page that say so. */
export interface Finding { id: string; topic: FindingTopic; text: string; quote: string; url: string; title: string }

export interface Dossier {
  name: string;
  summary: string;
  findings: Finding[];
  /** What was looked for and not found, so the founder knows where to ask. */
  missing: string[];
  pages: { url: string; title: string }[];
  searches: number;
  readAt: string;
}

export interface FunderPlan {
  chance: "strong" | "possible" | "long_shot";
  verdict: string;
  blockers: { text: string; fix: string }[];
  /** Where the founder's own words meet something the funder has shown it cares about. */
  meets: { yours: string; theirs: string; line: string; refs: string[] }[];
  steps: { do: string; detail: string; refs: string[] }[];
  meeting: { where: string; how: string; refs: string[] }[];
  pitch: { format: "form" | "deck"; lead: string; order: { part: string; say: string; why: string; refs: string[] }[]; leaveOut: string[] };
  questions: { q: string; prepare: string }[];
  storyGaps: { ask: string; why: string; example?: string }[];
  factsVersion: string;
  createdAt: string;
}

export type ResearchStatus = "searching" | "reading" | "planning" | "ready" | "failed";

export interface Research {
  key: string;
  name: string;
  form: boolean;
  status: ResearchStatus;
  pagesRead: number;
  dossier: Dossier | null;
  plan: FunderPlan | null;
  reworks: number;
  error?: string;
  startedAt: string;
}
export type ResearchSummary = Pick<Research, "key" | "name" | "form" | "status" | "startedAt"> & { chance?: FunderPlan["chance"]; emails: { email: string; url: string }[] };

export const CHANCE_LABEL: Record<FunderPlan["chance"], string> = { strong: "Strong fit", possible: "Worth a try", long_shot: "Long shot" };

/** The few matches worth going deep on: best first, with forms (grants, programmes) ahead of investors. */
export function bestToResearch(targets: Target[], n = 10): Target[] {
  const ok = targets.filter((t) => !t.illustrative && (t.match ?? 0) >= 50);
  const byMatch = (a: Target, b: Target) => (b.match ?? 0) - (a.match ?? 0);
  return [...ok.filter(isApplication).sort(byMatch), ...ok.filter((t) => !isApplication(t)).sort(byMatch)].slice(0, n);
}

/** An application the founder typed in has no match behind it, so it gets a key of its own. */
export const applicationKey = (a: { id: string; targetId?: string }) => a.targetId ?? `app-${a.id}`;
export const researchHref = (key: string) => `/workspace/scout/research?for=${encodeURIComponent(key)}`;
