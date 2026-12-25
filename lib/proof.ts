import type { Intake } from "./types";

/**
 * "Why you": the answer to an investor's bluntest question, why should I back you?
 * The founder collects proof (things they've really done), and the answer is written only
 * from that proof. Shared by the browser and the server.
 */

export type ProofKind = "win" | "built" | "credential" | "insight" | "traction" | "vouch" | "setback";
/** "founder" proof is about the person and follows them to every business; "project" proof belongs to one business. */
export type ProofScope = "founder" | "project";
export type ProofSource = "you" | "file" | "link" | "paste";

export interface ProofItem {
  id: string;
  kind: ProofKind;
  scope: ProofScope;
  /** What happened, in the founder's words. For "vouch", the other person's exact words. */
  text: string;
  /** Who said it (vouch only). */
  who?: string;
  link?: string;
  source: ProofSource;
  /** The file name or web address it was read from. */
  sourceName?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProofDraft = Pick<ProofItem, "kind" | "scope" | "text" | "who" | "link" | "source" | "sourceName">;

export interface BackAnswer {
  /** The answer in one sentence. */
  headline: string;
  /** What's special about you. */
  special: string;
  /** What makes you able to pull this off. */
  capable: string;
  /** Each claim rests on one piece of proof. */
  points: { claim: string; proofId: string }[];
  /** The doubt an investor will have, said first, with a straight answer. */
  weakSpot: { worry: string; answer: string } | null;
  /** About 50 words, for a first message or saying out loud. */
  short: string;
  /** What would make the answer stronger, with small steps. */
  stronger: { what: string; how: string }[];
  by: "ai" | "rules" | "founder";
  /** Proof was changed or removed after this was written, so it isn't used anywhere until it's checked. */
  stale?: boolean;
  writtenAt: string;
}

/** Per 30 days. Each file read costs well under a penny or two, each answer about 5p to 10p. */
export const PROOF_LIMITS = {
  free: { reads: 5, writes: 3 },
  pro: { reads: 40, writes: 20 },
  admin: { reads: 300, writes: 100 },
} as const;

export const MAX_ITEMS = 40;
export const MAX_TEXT = 1200;
export const MIN_PROOF = 2;
export const MAX_FILE_BYTES = 4_000_000;

export const KINDS: Record<ProofKind, { label: string; question: string; hint: string; placeholder: string; scope: ProofScope }> = {
  win: {
    label: "Hard thing finished",
    question: "What's the hardest thing you've ever finished?",
    hint: "It doesn't have to be a business. Say what it was, what got in the way, and how it ended.",
    placeholder: "I finished my degree while working nights at a warehouse. Three years, one failed module, retook it, passed.",
    scope: "founder",
  },
  built: {
    label: "Built, ran or sold",
    question: "What have you built, run or sold before?",
    hint: "A shop, an app, an event, a team. Add a number if you have one: people, money or months.",
    placeholder: "I ran a weekend food stall for two summers and paid three people from it.",
    scope: "founder",
  },
  insight: {
    label: "Knows the problem",
    question: "What do you know about this problem that most people get wrong?",
    hint: "The thing you only learn by living it or working in it.",
    placeholder: "Everyone thinks customers leave over price. They leave because nobody rings them back.",
    scope: "project",
  },
  traction: {
    label: "Done so far",
    question: "What have you already got done, with the little you have?",
    hint: "Sign-ups, sales, a working version, talks with customers. Small and real beats big and vague.",
    placeholder: "Built the first version myself in six weeks. 14 people use it and two of them pay.",
    scope: "project",
  },
  vouch: {
    label: "Someone else's word",
    question: "Who would put their name behind you, and what did they say?",
    hint: "Use their exact words, from a letter, email or message. Only name people who are happy to be named.",
    placeholder: "When everything went wrong on opening night, this is the person who fixed it.",
    scope: "founder",
  },
  setback: {
    label: "Got back up",
    question: "When did something go badly wrong, and what did you do next?",
    hint: "Investors back people who don't fold. Say what broke, what you did, and what you do differently now.",
    placeholder: "My first supplier vanished with the deposit. I found another in four days and now I never pay everything up front.",
    scope: "founder",
  },
  credential: {
    label: "Job, training or award",
    question: "Which job, training or award makes you right for this?",
    hint: "Only what matters for this business. Leave the rest on your CV.",
    placeholder: "Five years as a hospital booking clerk. I took the calls this product replaces.",
    scope: "founder",
  },
};
export const KIND_IDS = Object.keys(KINDS) as ProofKind[];

/** The five things the page looks for in the proof. Each one answers a different doubt. */
export const CHECKS: { id: string; label: string; doubt: string; kinds: ProofKind[]; ask: ProofKind; how: string }[] = [
  { id: "finish", label: "You finish hard things", doubt: "Will they see it through?", kinds: ["win", "built", "credential"], ask: "win", how: "Tell me one hard thing you finished. Work, study, family, sport: it all counts if it was hard and you got there." },
  { id: "know", label: "You know this problem", doubt: "Do they really get it?", kinds: ["insight"], ask: "insight", how: "Think of the last time you explained this problem and someone said \"I never knew that\". Write that down." },
  { id: "moving", label: "You've already started", doubt: "Is this just talk?", kinds: ["traction"], ask: "traction", how: "Talk to five people who have this problem this week and write down what they say. That counts as started." },
  { id: "vouched", label: "Someone vouches for you", doubt: "Says who?", kinds: ["vouch"], ask: "vouch", how: "Ask one person who has seen you work. I've written the message for you below." },
  { id: "resilient", label: "You get back up", doubt: "What happens when it breaks?", kinds: ["setback"], ask: "setback", how: "Pick one thing that went wrong and what you did in the week after." },
];

export const coverage = (items: Pick<ProofItem, "kind">[]) => CHECKS.map((c) => ({ ...c, ok: items.some((i) => c.kinds.includes(i.kind)) }));

/** A message asking someone for a recommendation, ready to send. */
export function vouchRequest(intake: Pick<Intake, "founderName" | "companyName" | "building">) {
  const what = intake.building.trim().replace(/\.$/, "");
  return `Hi [their name],

I'm raising money for ${intake.companyName.trim() || "my business"}, and investors want to hear from someone who has seen me work.${what ? `\nIn one line, here's what it does: ${what}.` : ""}

Would you write me three or four lines? Just the truth:
1. How you know me.
2. One thing you saw me do when it was difficult.
3. Whether you'd work with me again, and why.

An email back is perfect. Is it OK if I share it with your name and job title?

Thank you,
${intake.founderName.trim() || "[your name]"}`;
}

export const firstSentence = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? t;
};

const ORDER: ProofKind[] = ["traction", "built", "win", "insight", "credential", "setback", "vouch"];

/** Without Claude: the founder's own words, put in the order an investor wants them. Nothing is added. */
export function rulesAnswer(items: ProofItem[]): BackAnswer {
  const by = (...ks: ProofKind[]) => items.filter((i) => ks.includes(i.kind)).sort((a, b) => ks.indexOf(a.kind) - ks.indexOf(b.kind));
  const own = [...items].filter((i) => i.kind !== "vouch").sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const lead = own[0] ?? items[0];
  const join = (xs: ProofItem[], n: number) => xs.slice(0, n).map((x) => x.text.trim()).join(" ");
  const short: string[] = [];
  for (const i of own) {
    const s = firstSentence(i.text);
    if ([...short, s].join(" ").split(/\s+/).length > 60 && short.length) break;
    short.push(s);
  }
  return {
    headline: lead ? firstSentence(lead.text) : "",
    special: join(by("insight", "credential"), 2),
    capable: join(by("built", "win", "traction", "setback"), 3),
    points: items.slice(0, 6).map((i) => ({ claim: i.kind === "vouch" ? `"${firstSentence(i.text)}"${i.who ? ` ${i.who}` : ""}` : firstSentence(i.text), proofId: i.id })),
    weakSpot: null,
    short: short.join(" "),
    stronger: coverage(items).filter((c) => !c.ok).slice(0, 3).map((c) => ({ what: c.label, how: c.how })),
    by: "rules",
    writtenAt: new Date().toISOString(),
  };
}

export function answerText(a: BackAnswer): string {
  return [a.headline, a.special, a.capable, a.points.map((p) => `• ${p.claim}`).join("\n"), a.weakSpot ? `${a.weakSpot.worry}\n${a.weakSpot.answer}` : ""]
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n\n");
}

/* ---------- Checking that nothing was made up ---------- */

const WORDS: Record<string, string> = {
  two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
  fifteen: "15", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90",
};
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };

/** Every number in the text, written the same way: "£12k", "12,000" and "12 thousand" all become "12000". */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  const t = text.toLowerCase();
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(k|m|bn|thousand|million|billion)?\b/g)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(n)) out.add(String(m[2] ? Math.round(n * SCALE[m[2]] * 100) / 100 : n));
  }
  // "3rd", "24hr" and "5x" have no word break after the digits.
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)(?=[a-z])(?!(?:k|m|bn|thousand|million|billion)\b)/g)) out.add(String(Number(m[1].replace(/,/g, ""))));
  for (const [w, d] of Object.entries(WORDS)) if (new RegExp(`\\b${w}\\b`).test(t)) out.add(d);
  return out;
}

/** Numbers in the writing that the founder never gave. */
export function inventedNumbers(written: string, given: string): string[] {
  const known = numbersIn(given);
  return [...numbersIn(written)].filter((n) => !known.has(n));
}

const CLICHES = /\b(passionate|passion|visionary|game[- ]chang\w+|disrupt\w*|revolution\w*|cutting[- ]edge|world[- ]class|rockstar|ninja|driven individual|results[- ]driven|proven track record|think(?:ing)? outside the box|uniquely (?:positioned|placed|qualified)|relentless\w*|synerg\w+|unwavering|testament to|deeply committed)\b/gi;
export const clichesIn = (text: string) => [...new Set((text.match(CLICHES) ?? []).map((s) => s.toLowerCase()))];

/** Lowercase, straight quotes, single spaces: so a quote can be compared with the letter it came from. */
export const normal = (s: string) => s.toLowerCase().replace(/[\u2018\u2019\u201a]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();

/* ---------- Tidying what the browser or Claude sends ---------- */

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").replace(/\u0000/g, "").trim().slice(0, max) : "");

export function cleanLink(v: unknown): string {
  const s = str(v, 500);
  if (!s) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".") ? u.href : "";
  } catch {
    return "";
  }
}

export function cleanDraft(v: unknown): ProofDraft | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const kind = KIND_IDS.includes(o.kind as ProofKind) ? (o.kind as ProofKind) : null;
  const text = str(o.text, MAX_TEXT);
  if (!kind || !text) return null;
  const who = kind === "vouch" ? str(o.who, 160) : "";
  const link = cleanLink(o.link);
  const sourceName = str(o.sourceName, 200);
  return {
    kind,
    scope: o.scope === "project" || o.scope === "founder" ? o.scope : KINDS[kind].scope,
    text,
    ...(who ? { who } : {}),
    ...(link ? { link } : {}),
    source: ["file", "link", "paste"].includes(o.source as string) ? (o.source as ProofSource) : "you",
    ...(sourceName ? { sourceName } : {}),
  };
}

export function cleanAnswer(v: unknown): BackAnswer | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const headline = str(o.headline, 300);
  if (!headline) return null;
  const list = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]).filter((i) => i && typeof i === "object") : []);
  const w = o.weakSpot as Record<string, unknown> | null;
  const worry = str(w?.worry, 300);
  const answer = str(w?.answer, 800);
  return {
    headline,
    special: str(o.special, 1500),
    capable: str(o.capable, 1500),
    points: list(o.points).map((p) => ({ claim: str(p.claim, 400), proofId: str(p.proofId, 60) })).filter((p) => p.claim).slice(0, 8),
    weakSpot: worry && answer ? { worry, answer } : null,
    short: str(o.short, 900),
    stronger: list(o.stronger).map((s) => ({ what: str(s.what, 200), how: str(s.how, 400) })).filter((s) => s.what).slice(0, 4),
    by: o.by === "ai" || o.by === "rules" ? o.by : "founder",
    writtenAt: typeof o.writtenAt === "string" && !Number.isNaN(Date.parse(o.writtenAt)) ? o.writtenAt : new Date().toISOString(),
  };
}
