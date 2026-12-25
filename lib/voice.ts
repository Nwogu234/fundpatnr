import { bracketsIn, daysUntil } from "./apply";
import { formatGBP, stageLabel } from "./briefing";
import { FREE_MATCH_LIMIT } from "./limits";
import { buildReadiness, nextBestStep } from "./readiness";
import type { CompanyProfile, PitchFacts, Workspace } from "./types";

/**
 * Talk: the phone screen where founders speak instead of typing. Shared by the browser and
 * the server. Simple requests are answered here, instantly and for free; anything else goes
 * to Claude (lib/voice-ai.ts). Nothing spoken is ever saved until the founder has seen it.
 */

/** Requests that go to Claude, per rolling 30 days. The server enforces it. */
export const VOICE_LIMITS = { free: 30, pro: 300 } as const;
/** Longer text than this is opened in the full workspace, so a spoken edit can never cut it short. */
const EDITABLE_CHARS = 3000;
const CONTEXT_CHARS = 40_000;

/** Something in the workspace that can be read out, changed or shared by name. */
export interface VoiceField {
  key: string;
  label: string;
  value: string;
  kind: "text" | "money";
  /** Other ways a founder might say it. */
  aka?: string[];
  /** Too long to change by voice. */
  long?: boolean;
}

export interface VoiceShare {
  key: string;
  label: string;
  text: string;
  /** Counts towards the free plan's exports, the same as Copy in Pitch pack. */
  counts: boolean;
  aka: string[];
}

export interface VoiceChange {
  key: string;
  value: string;
}

export type VoiceReply =
  | { kind: "change"; say: string; changes: VoiceChange[] }
  | { kind: "answer"; say: string; lines?: string[] }
  | { kind: "share"; say: string; shareKey: string }
  | { kind: "open"; say: string; href: string }
  | { kind: "unclear"; say: string }
  | { kind: "undo" };

/** Pages a spoken request can open. */
export const VOICE_PAGES: { href: string; label: string; match: RegExp }[] = [
  { href: "/workspace/pitch", label: "Pitch pack", match: /\b(pitch ?(pack|deck)?|deck|slides?)\b/ },
  { href: "/workspace/apply", label: "Apply", match: /\b(appl(y|ications?)|grant forms?)\b/ },
  { href: "/workspace/scout", label: "Who fits", match: /\b(who fits|matches|investors|funders|backers|scout)\b/ },
  { href: "/workspace/outreach", label: "Outreach", match: /\b(outreach|messages?|emails?)\b/ },
  { href: "/workspace/plan", label: "Funding plan", match: /\b(plan|route)\b/ },
  { href: "/workspace/profile", label: "Profile", match: /\bprofile\b/ },
  { href: "/workspace", label: "Home", match: /\b(home|workspace|dashboard)\b/ },
];

const PROFILE_FIELDS: [keyof Pick<CompanyProfile, "oneLiner" | "customer" | "problem" | "traction" | "team">, string, string[]][] = [
  ["oneLiner", "One-line description", ["one liner", "one line", "description", "tagline"]],
  ["customer", "Customer", ["customers", "target customer"]],
  ["problem", "The problem", ["problem"]],
  ["traction", "Proof so far", ["traction", "proof", "progress", "users"]],
  ["team", "Team", ["founders"]],
];

const FACT_FIELDS: [keyof PitchFacts, string, string[]][] = [
  ["problem", "The problem (pitch notes)", []],
  ["solution", "How it works (pitch notes)", ["solution", "how it works"]],
  ["traction", "Proof so far (pitch notes)", []],
  ["team", "Team (pitch notes)", []],
  ["market", "Market (pitch notes)", ["market"]],
  ["model", "How it makes money (pitch notes)", ["business model", "pricing", "price"]],
  ["competition", "Alternatives (pitch notes)", ["competition", "competitors"]],
  ["whyNow", "Why now (pitch notes)", ["why now"]],
  ["milestone", "12-month milestone (pitch notes)", ["milestone"]],
];

const slideName = (title: string) => title.replace(/^\d+[.)]\s*/, "");

/** Everything that can be changed by voice, with its current value. */
export function voiceFields(ws: Workspace): VoiceField[] {
  const out: VoiceField[] = [];
  const add = (key: string, label: string, value: string | undefined, aka: string[] = [], kind: VoiceField["kind"] = "text") =>
    out.push({ key, label, value: value ?? "", kind, aka, ...((value ?? "").length > EDITABLE_CHARS ? { long: true } : {}) });

  const i = ws.intake;
  add("intake.ask", "Amount you're raising", String(i.ask || ""), ["ask", "raise", "amount", "funding amount", "target"], "money");
  add("intake.spend", "What the money is for", i.spend, ["use of funds", "spend", "what the money is for"]);
  add("intake.companyName", "Company name", i.companyName, ["company name", "business name"]);
  add("intake.building", "What you're building", i.building, ["what i'm building", "what we're building"]);
  add("intake.location", "Location", i.location, ["location", "city", "where i'm based"]);

  if (ws.profile) for (const [k, label, aka] of PROFILE_FIELDS) add(`profile.${k}`, label, ws.profile[k], aka);
  // Pitch notes that only repeat the profile aren't listed twice.
  for (const [k, label, aka] of FACT_FIELDS) {
    const v = ws.pitchFacts?.[k]?.trim() ?? "";
    const twin = ws.profile && k in ws.profile ? String(ws.profile[k as "problem"] ?? "").trim() : null;
    if (twin === null || (v && v !== twin)) add(`facts.${k}`, label, v, aka);
  }

  if (ws.summary) {
    add("summary.tagline", "Summary: tagline", ws.summary.tagline);
    ws.summary.sections.forEach((s, n) => add(`summary.${n}`, `Summary: ${s.title}`, s.body));
  }
  ws.slides?.forEach((s, n) => {
    const name = `Slide ${n + 1}, ${slideName(s.title)}`;
    if (s.headline !== undefined) add(`slide.${n}.headline`, `${name}: headline`, s.headline);
    add(`slide.${n}.body`, `${name}: points`, s.body);
    if (s.stat) add(`slide.${n}.stat`, `${name}: big number`, s.stat.value);
  });
  ws.grantAnswers?.forEach((s, n) => add(`grant.${n}`, `Grant answer: ${s.title}`, s.body));
  for (const a of ws.applications ?? []) {
    if (a.status === "submitted") continue;
    for (const q of a.questions) if (q.kind !== "you") add(`app.${a.id}.${q.id}`, `${a.programme || "Application"}: ${q.question.slice(0, 120)}`, q.answer);
  }
  for (const o of ws.outreach) {
    if (o.status !== "Draft") continue;
    add(`msg.${o.id}.subject`, `Message to ${o.targetName}: subject`, o.subject);
    add(`msg.${o.id}.body`, `Message to ${o.targetName}`, o.body);
  }
  return out;
}

/** Saves one spoken change. Unknown keys and nonsense amounts leave the workspace as it was. */
export function setVoiceField(ws: Workspace, key: string, value: string): Workspace {
  const now = new Date().toISOString();
  const parts = key.split(".");
  const [area, a, b] = parts;
  if (area === "intake") {
    if (a === "ask") {
      const n = Number(value);
      return value.trim() && Number.isFinite(n) && n > 0 && n <= 1e9 ? { ...ws, intake: { ...ws.intake, ask: Math.round(n) } } : ws;
    }
    return ["spend", "companyName", "building", "location"].includes(a) ? { ...ws, intake: { ...ws.intake, [a]: value } } : ws;
  }
  if (area === "profile" && ws.profile && PROFILE_FIELDS.some(([k]) => k === a)) {
    return { ...ws, profile: { ...ws.profile, [a]: value, sources: { ...ws.profile.sources, [a]: "founder" } } };
  }
  if (area === "facts" && FACT_FIELDS.some(([k]) => k === a)) {
    const empty: PitchFacts = { problem: "", solution: "", traction: "", team: "", market: "", model: "", competition: "", whyNow: "", milestone: "", notes: "" };
    return { ...ws, pitchFacts: { ...empty, ...ws.pitchFacts, [a]: value } };
  }
  if (area === "summary" && ws.summary) {
    if (a === "tagline") return { ...ws, summary: { ...ws.summary, tagline: value } };
    return { ...ws, summary: { ...ws.summary, sections: ws.summary.sections.map((s, n) => (String(n) === a ? { ...s, body: value } : s)) } };
  }
  if (area === "slide" && ws.slides) {
    return {
      ...ws,
      slides: ws.slides.map((s, n) => {
        if (String(n) !== a) return s;
        if (b === "headline") return { ...s, headline: value };
        if (b === "stat" && s.stat) return { ...s, stat: { ...s.stat, value } };
        return b === "body" ? { ...s, body: value } : s;
      }),
    };
  }
  if (area === "grant" && ws.grantAnswers) return { ...ws, grantAnswers: ws.grantAnswers.map((s, n) => (String(n) === a ? { ...s, body: value } : s)) };
  if (area === "app") {
    return {
      ...ws,
      applications: ws.applications?.map((x) =>
        x.id === a ? { ...x, updatedAt: now, questions: x.questions.map((q) => (q.id === b ? { ...q, answer: value, by: "founder" as const, done: false } : q)) } : x,
      ),
    };
  }
  if (area === "msg") {
    // Message ids can contain dots, so the field name is whatever follows the last one.
    const field = parts[parts.length - 1];
    const id = parts.slice(1, -1).join(".");
    if (field !== "subject" && field !== "body") return ws;
    // An approved message that changes needs approving again, the same as editing it in Outreach.
    return { ...ws, outreach: ws.outreach.map((o) => (o.id === id && o.status === "Draft" ? { ...o, [field]: value, approved: false, updatedAt: now } : o)) };
  }
  return ws;
}

export const showValue = (f: Pick<VoiceField, "kind">, value: string) => (f.kind === "money" && value.trim() ? formatGBP(Number(value)) : value);

/** Figures in the new text that weren't in the old: the part most easily misheard. */
export function newNumbers(before: string, after: string): string[] {
  const find = (s: string) => s.match(/[£$€₦]?\d[\d,.]*\d\s?(?:%|[kmb]n?\b)?|[£$€₦]?\d\s?(?:%|[kmb]n?\b)?/gi)?.map((x) => x.trim()) ?? [];
  const old = new Set(find(before));
  return [...new Set(find(after))].filter((n) => !old.has(n));
}

/** Finished text that can go straight to WhatsApp, email or anywhere else. */
export function voiceShares(ws: Workspace): VoiceShare[] {
  const out: VoiceShare[] = [];
  const company = ws.intake.companyName || ws.profile?.name || "Our company";
  const line = ws.profile?.oneLiner.trim() || ws.summary?.tagline.trim() || ws.intake.building.trim();
  if (line) out.push({ key: "oneliner", label: "One-line description", text: line.toLowerCase().startsWith(company.toLowerCase()) ? line : `${company}: ${line}`, counts: false, aka: ["one liner", "one line", "description"] });
  if (ws.summary) {
    const s = ws.summary;
    out.push({ key: "summary", label: "One-page summary", text: `${company}\n${s.tagline}\n\n${s.sections.map((x) => `${x.title}\n${x.body}`).join("\n\n")}`, counts: true, aka: ["summary", "one pager", "one page"] });
  }
  ws.slides?.forEach((s, n) => {
    const name = slideName(s.title);
    const text = [s.headline, s.stat ? `${s.stat.value} ${s.stat.label}` : "", s.body].filter(Boolean).join("\n");
    out.push({ key: `slide.${n}`, label: `Slide ${n + 1}: ${name}`, text, counts: true, aka: [`${name} slide`, `slide ${n + 1}`] });
  });
  for (const a of ws.applications ?? []) {
    const done = a.questions.filter((q) => q.answer.trim());
    if (done.length) out.push({ key: `app.${a.id}`, label: `${a.programme || "Application"} answers`, text: done.map((q) => `${q.question}\n${q.answer}`).join("\n\n"), counts: true, aka: [a.programme, "application", "answers"].filter(Boolean) });
  }
  return out;
}

/** What Claude needs to answer a question, in plain lines. Locked matches stay locked. */
export function voiceSnapshot(ws: Workspace, isPro: boolean): string {
  const step = ws.briefing ? nextBestStep(buildReadiness(ws)) : null;
  const matches = ws.targets.filter((t) => !t.illustrative);
  const lines = [
    `Company stage: ${stageLabel(ws.intake.stage) || "not given"}`,
    ws.briefing ? `Funding plan: ${ws.briefing.headline}` : "Funding plan: not made yet",
    step ? `Best next step: ${step.label}. ${step.how.join(" ")}` : "",
    ...(ws.applications ?? []).slice(0, 8).map((a) => `Application: ${a.programme || "unnamed"}, ${a.status}, ${a.questions.filter((q) => q.answer.trim()).length} of ${a.questions.length} questions answered, deadline ${a.deadline || a.deadlineNote || "not known"}`),
    ...matches.slice(0, isPro ? 10 : FREE_MATCH_LIMIT).map((t) => `Match: ${t.name} (${t.org}), ${t.match ?? "?"}% fit, ${t.timing || "no timing given"}. ${t.thesis.slice(0, 200)}`),
    ...ws.outreach.slice(0, 10).map((o) => `Message to ${o.targetName}: ${o.status}${o.reply ? `, they replied: ${o.reply.summary}` : ""}`),
  ];
  return lines.filter(Boolean).join("\n").slice(0, 6000);
}

/** The fields sent to Claude, shortest-lived last, within a size that keeps each request cheap. */
export function fieldsForClaude(ws: Workspace): VoiceField[] {
  let room = CONTEXT_CHARS;
  const out: VoiceField[] = [];
  for (const { key, label, value, kind, long } of voiceFields(ws)) {
    const v = long ? `${value.slice(0, 200)}…` : value;
    room -= v.length + label.length + 40;
    if (room < 0) break;
    out.push({ key, label, value: v, kind, ...(long ? { long } : {}) });
  }
  return out;
}

/* ---------------- Requests that don't need Claude ---------------- */

const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[-–—]/g, " ").replace(/[^a-z0-9'£$€₦.,% ]/g, " ").replace(/\s+/g, " ").trim().replace(/[.,]+$/, "");
const has = (text: string, phrase: string) => ` ${text} `.includes(` ${norm(phrase)} `);

/** "80k", "£80,000" or "1.2 million" as a number. null if it's unclear or in another currency. */
export function parsePounds(text: string): number | null {
  const t = text.toLowerCase().trim();
  if (/[$€₦]|dollar|euro|naira|\busd\b|\beur\b|\bngn\b/.test(t)) return null;
  const m = t.match(/^£?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(k|thousand|grand|m|million)?\s*(?:pounds?|gbp|quid)?$/);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "") + (m[2] ?? ""));
  const unit = m[3];
  const total = Math.round(n * (!unit ? 1 : unit[0] === "m" ? 1e6 : 1e3));
  return total > 0 && total <= 1e9 ? total : null;
}

/** Longest matching name wins, so "problem slide" beats "problem". */
function named<T extends { label: string; aka?: string[] }>(items: T[], text: string): T | null {
  let best: T | null = null;
  let size = 0;
  for (const it of items) for (const n of [it.label, ...(it.aka ?? [])]) if (n && n.length > size && has(text, n)) [best, size] = [it, n.length];
  return best;
}

/**
 * Answers simple requests without Claude. Returns null when it isn't sure, so nothing is guessed.
 * `aiOn` false means there's nowhere else to send it, so plain "change my X to Y" is handled too.
 */
export function rulesReply(said: string, ws: Workspace, isPro: boolean, aiOn: boolean): VoiceReply | null {
  const t = norm(said);
  if (!t) return null;
  if (/^(undo|undo (that|it|the last (one|change)))$/.test(t)) return { kind: "undo" };

  if (/^(what's|what is|what should i do|tell me)?\s*(my )?(next( step)?|what's next|what to do next)$/.test(t) || /^what (should|do) i do (next|now|today)$/.test(t)) {
    const step = ws.briefing ? nextBestStep(buildReadiness(ws)) : null;
    if (step) return { kind: "answer", say: `Next: ${step.label}. It takes about ${step.time}.`, lines: step.how };
    return ws.briefing ? { kind: "answer", say: "Every readiness step you can do now is ticked. Next is getting in front of backers." } : { kind: "open", say: "First, tell me about your business so I can make a plan.", href: "/workspace" };
  }

  if (/^(what|when|show|any|tell me|my|list)?.{0,24}\b(deadlines?|due)\b.{0,12}$/.test(t) && t.split(" ").length <= 8) {
    const open = (ws.applications ?? []).filter((a) => a.status !== "submitted");
    if (!open.length) return { kind: "answer", say: "You have no applications on the go, so no deadlines yet." };
    const dated = open
      .map((a) => ({ a, d: daysUntil(a.deadline) }))
      .sort((x, y) => (x.d ?? 1e6) - (y.d ?? 1e6));
    const when = (d: number | null, note?: string) => (d === null ? note || "no date found, check their site" : d < 0 ? "the date has passed" : d === 0 ? "today" : `${d} day${d === 1 ? "" : "s"} left`);
    return { kind: "answer", say: dated.length === 1 ? "One application on the go." : `${dated.length} applications on the go, soonest first.`, lines: dated.slice(0, 6).map(({ a, d }) => `${a.programme || "Unnamed application"}: ${when(d, a.deadlineNote)}`) };
  }

  if (/^(who fits( me)?|(show me |who are |what are )?my (top |best )?(matches|investors|funders|backers))$/.test(t)) {
    const real = ws.targets.filter((x) => !x.illustrative);
    if (!real.length) return { kind: "open", say: "I haven't looked for backers for you yet. Start a search in Who fits.", href: "/workspace/scout" };
    const top = real.slice(0, isPro ? 5 : FREE_MATCH_LIMIT);
    return { kind: "answer", say: `Your top ${top.length === 1 ? "match" : `${top.length} matches`}.`, lines: top.map((x) => `${x.name}${x.org && x.org !== x.name ? ` (${x.org})` : ""}${x.match ? `, ${x.match}% fit` : ""}`) };
  }

  const words = t.split(" ").length;
  const share = t.match(/^(?:please )?(?:share|send|copy)(?: me)?(?: my| the| our)? (.+)$/);
  if (share && words <= 9) {
    if (/^(pitch )?(deck|slides)$/.test(share[1])) return { kind: "open", say: "Your deck is in Pitch pack, where you can save it as a PDF or PowerPoint.", href: "/workspace/pitch" };
    const hit = named(voiceShares(ws), share[1]);
    if (hit) return { kind: "share", say: `Here's your ${hit.label.charAt(0).toLowerCase()}${hit.label.slice(1)}.`, shareKey: hit.key };
  }

  const open = t.match(/^(?:open|go to|take me to)(?: my| the)? (.+)$/);
  if (open && words <= 7) {
    const page = VOICE_PAGES.find((p) => p.match.test(open[1]));
    if (page) return { kind: "open", say: `Opening ${page.label}.`, href: page.href };
  }

  const change = said.trim().match(/^(?:please\s+)?(?:change|set|update|make)\s+(?:my|our|the)?\s*(.+?)\s+(?:to|as)\s+(.+?)[.\s]*$/i);
  if (change) {
    const name = norm(change[1]);
    const field = voiceFields(ws).find((f) => !f.long && [f.label, ...(f.aka ?? [])].some((n) => norm(n) === name));
    if (field?.kind === "money") {
      const n = parsePounds(change[2]);
      if (n) return { kind: "change", say: "Here's the change. Check the amount before you save.", changes: [{ key: field.key, value: String(n) }] };
      if (!aiOn) return { kind: "unclear", say: "I need that amount in pounds, for example \u201c80 thousand\u201d." };
    } else if (field && !aiOn) {
      const v = change[2].trim();
      return { kind: "change", say: "Here's the change. Check it before you save.", changes: [{ key: field.key, value: v.charAt(0).toUpperCase() + v.slice(1) }] };
    }
  }
  return null;
}

/** Brackets left to fill, so nothing half-finished gets shared by accident. */
export const gapsIn = (text: string) => bracketsIn(text).length;
