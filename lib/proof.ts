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

/**
 * Each question has to make sense on its own: what it's about, why investors ask, and an example answer.
 * "{company}" is replaced with the business's name.
 */
export const KINDS: Record<ProofKind, { label: string; question: string; why: string; tip: string; example: string; scope: ProofScope }> = {
  win: {
    label: "Something hard you finished",
    question: "What is something difficult you started and finished?",
    why: "Building a business takes years. Investors want to see that you don't give up halfway.",
    tip: "It can be from work, study, sport or family life. Say what it was, what made it hard, and how it ended.",
    example: "I finished my degree while working nights at a warehouse. It took three years. I failed one module, took it again and passed.",
    scope: "founder",
  },
  built: {
    label: "Something you built, ran or sold",
    question: "Have you ever built, run or sold something before {company}?",
    why: "Investors feel safer when you've done something similar before, even if it was small.",
    tip: "It can be a shop, a market stall, an app, an event or a team you led. Add a number if you have one, such as how many people or how much money.",
    example: "I ran a weekend food stall for two summers. I paid three people from the money it made.",
    scope: "founder",
  },
  credential: {
    label: "Job, training or award",
    question: "Which job, course or award has prepared you to run {company}?",
    why: "It shows investors you already have skills or knowledge this business needs.",
    tip: "Only add the ones that help with this business. You don't need to list your whole CV.",
    example: "I worked as a hospital booking clerk for five years. I answered the calls that our app now replaces.",
    scope: "founder",
  },
  insight: {
    label: "What you know about your customers' problem",
    question: "What do you know about your customers' problem that most people don't?",
    why: "Your customers' problem is the thing {company} fixes for them. Investors want to see you understand it better than other people who might try to fix it.",
    tip: "Think of something you learned by having the problem yourself, or by working with people who have it.",
    example: "People think patients miss appointments because they forget. Really, they ring to change the time and nobody answers.",
    scope: "project",
  },
  traction: {
    label: "What you've done so far",
    question: "What have you already done for {company}?",
    why: "It shows investors this is a real business you're working on, not only an idea.",
    tip: "List anything real: a first version, sign-ups, sales, or customers you've talked to. Small numbers are fine.",
    example: "I built the first version myself in six weeks. 14 people use it and two of them pay.",
    scope: "project",
  },
  vouch: {
    label: "A recommendation from someone",
    question: "What has someone said or written about how you work?",
    why: "Investors trust it more when another person says you're good, not only you.",
    tip: "Copy their exact words from a letter, email or message. It could be a boss, a customer or a teacher. Check they're happy for you to share it.",
    example: "On opening night everything went wrong, and Sam was the one who fixed it.",
    scope: "founder",
  },
  setback: {
    label: "A problem you got through",
    question: "Tell me about a time something went wrong at work or in a business. What did you do about it?",
    why: "Things go wrong in every new business. Investors want to know how you'll handle it.",
    tip: "Say what went wrong, what you did next, and what you do differently now.",
    example: "My first supplier took my deposit and disappeared. I found a new one in four days. Now I never pay the full amount up front.",
    scope: "founder",
  },
};
/** Puts the business's name into a question. */
export const named = (text: string, company: string) => text.replaceAll("{company}", company.trim() || "your business");
export const KIND_IDS = Object.keys(KINDS) as ProofKind[];

/** The five things investors want to know about a founder, and which proof answers each one. */
export const CHECKS: { id: string; label: string; kinds: ProofKind[]; ask: ProofKind; how: string }[] = [
  { id: "finish", label: "Do you finish what you start?", kinds: ["win", "built", "credential"], ask: "win", how: "Add one difficult thing you finished. It can be from work, study, sport or family life." },
  { id: "know", label: "Do you understand your customers' problem?", kinds: ["insight"], ask: "insight", how: "Write down one thing you've learned about your customers' problem that surprised you." },
  { id: "moving", label: "Have you already started?", kinds: ["traction"], ask: "traction", how: "Talk to five possible customers this week and write down what they say. That counts as starting." },
  { id: "vouched", label: "Will someone recommend you?", kinds: ["vouch"], ask: "vouch", how: "Ask one person who has worked with you for a short recommendation. There's a message you can copy at the bottom of this page." },
  { id: "resilient", label: "Can you handle problems?", kinds: ["setback"], ask: "setback", how: "Add one time something went wrong, and what you did about it." },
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
    stronger: coverage(items).filter((c) => !c.ok).slice(0, 3).map((c) => ({ what: KINDS[c.ask].label, how: c.how })),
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
