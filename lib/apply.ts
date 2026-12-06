import type { Application, AppQuestion, AppTask, Intake, CompanyProfile } from "./types";

/**
 * "Apply with me": shared by the browser and the server. FundPatnr drafts every answer on a
 * grant or programme form, lists what to have ready, and the founder pastes and submits
 * on the funder's own site (forms need their login, their signature and their judgement).
 */

/**
 * How much "Apply with me" each plan gets. Change the numbers here and nowhere else:
 * the server enforces them and the page reads them for its copy.
 *   applications: new applications started (free: ever, pro: in the last 30 days)
 *   improves: "Improve" rewrites in the last 30 days, across all applications
 */
export const APPLY_LIMITS = {
  free: { applications: 1, window: "ever", improves: 15 },
  pro: { applications: 5, window: "month", improves: 100 },
} as const;
export const FREE_APPLICATION_LIMIT = APPLY_LIMITS.free.applications;
export const PRO_APPLICATIONS_A_MONTH = APPLY_LIMITS.pro.applications;

/** Applications that count towards a plan's limit right now. */
export function countedApplications(apps: { createdAt: string }[], plan: "free" | "pro"): number {
  if (APPLY_LIMITS[plan].window === "ever") return apps.length;
  const since = Date.now() - 30 * 86_400_000;
  return apps.filter((a) => new Date(a.createdAt).getTime() >= since).length;
}
/** Questions drafted per Claude call, so each call stays well inside the time limit. */
export const DRAFT_BATCH = 8;
export const MAX_QUESTIONS = 60;

export const countOf = (text: string, unit: "words" | "chars") =>
  unit === "chars" ? text.trim().length : text.trim() ? text.trim().split(/\s+/).length : 0;

export const bracketsIn = (text: string) => text.match(/\[[^\]\n]{2,80}\]/g) ?? [];

export function rid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID().slice(0, 8);
  return Math.random().toString(36).slice(2, 10);
}

export function newApplication(init: Partial<Application> = {}): Application {
  const now = new Date().toISOString();
  return {
    id: rid(),
    programme: "",
    funder: "",
    url: "",
    about: "",
    source: null,
    questions: [],
    tasks: [],
    eligibility: [],
    status: "started",
    createdAt: now,
    updatedAt: now,
    ...init,
  };
}

/** Where an application has got to, for the progress line and the list. */
export function progressOf(a: Application) {
  const toWrite = a.questions;
  const done = toWrite.filter((q) => q.done).length;
  const drafted = toWrite.filter((q) => q.answer.trim() || q.kind === "you").length;
  const tasksDone = a.tasks.filter((t) => t.done).length;
  return { questions: toWrite.length, drafted, done, tasks: a.tasks.length, tasksDone };
}

export function daysUntil(date?: string): number | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T23:59:00`);
  return Math.ceil((d.getTime() - Date.now()) / 86_400_000);
}

/** The headings most grant forms score under, for when the founder doesn't have the form yet. */
export const STANDARD_QUESTIONS: { section: string; question: string }[] = [
  { section: "Your project", question: "Describe your business in one sentence." },
  { section: "Your project", question: "What problem are you solving, and for whom?" },
  { section: "Your project", question: "How does your product or service solve it, and what is new about it?" },
  { section: "Market", question: "Who are your first customers, how many are there, and how will you reach them?" },
  { section: "Market", question: "Who else solves this problem, and why will customers choose you?" },
  { section: "Progress", question: "What progress have you made so far (users, sales, pilots, partners)?" },
  { section: "Team", question: "Who is on the team, and why are you the right people to do this?" },
  { section: "The money", question: "What will you spend the money on, and what will exist at the end?" },
  { section: "The money", question: "What are the biggest risks, and how will you manage them?" },
];

/** Splits pasted form text into questions: one per line or numbered item, skipping blank lines and short labels. */
export function splitQuestions(text: string): { section: string; question: string; limit?: AppQuestion["limit"] }[] {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  const out: { section: string; question: string; limit?: AppQuestion["limit"] }[] = [];
  let section = "Application";
  for (const raw of lines) {
    const line = raw.replace(/^(\d+[.)]|[-*•])\s*/, "");
    if (line.length < 4) continue;
    if (/^(section|part)\b/i.test(line) || (line.length < 40 && !/[?:]$/.test(line) && line === line.toUpperCase())) {
      section = line.replace(/^(section|part)\s*\d*[:.-]?\s*/i, "") || line;
      continue;
    }
    const m = line.match(/(\d{2,5})\s*(words?|characters?|chars?)/i);
    out.push({ section, question: line, ...(m ? { limit: { n: Number(m[1]), unit: /^w/i.test(m[2]) ? "words" : "chars" } } : {}) });
    if (out.length >= MAX_QUESTIONS) break;
  }
  return out;
}

export function toQuestions(rows: { section: string; question: string; limit?: AppQuestion["limit"] }[]): AppQuestion[] {
  return rows.map((r) => ({ id: rid(), section: r.section, question: r.question, kind: "write", answer: "", done: false, ...(r.limit ? { limit: r.limit } : {}) }));
}

/** Without Claude: an answer frame from the profile, with brackets where only the founder knows. */
export function fallbackAnswer(q: AppQuestion, intake: Intake, profile?: CompanyProfile): string {
  const t = q.question.toLowerCase();
  const p = profile;
  const name = intake.companyName || p?.name || "[company name]";
  if (/one sentence|pitch|describe your (business|startup|company)|summary/.test(t)) return p?.oneLiner || `${name} ${intake.building || "[what you do, for whom]"}`;
  if (/problem|need|challenge/.test(t)) return p?.problem || `[Who has the problem, how often, and what it costs them today.]`;
  if (/solution|product|how does|innovat|technolog/.test(t)) return p?.description || `${intake.building || "[what you're building]"}. [What is new about how it works.]`;
  if (/customer|market|reach/.test(t)) return `${p?.customer || "[who pays]"}. [How many of them there are, and how you'll reach the first ones.]`;
  if (/compet|alternativ|differen/.test(t)) return "[The two or three things customers use today, and why they'll switch to you.]";
  if (/traction|progress|validation|sales|users/.test(t)) return p?.traction || "[Your numbers so far: users, sales, pilots, sign-ups. A small real number beats a big vague claim.]";
  if (/team|founder|experience|why you/.test(t)) return p?.team || `${intake.founderName || "[your name]"}: [your background, in one or two lines, and why it fits this problem.]`;
  if (/spend|budget|money|cost|use of funds/.test(t)) return intake.spend || "[What the money pays for, roughly how much each, and what exists at the end.]";
  if (/risk/.test(t)) return "[Your top two or three risks, and what you'll do about each.]";
  return "[Your answer here.]";
}

/** Every application ends the same way: on the funder's site, by the founder. */
export function finalTasks(a: Application): AppTask[] {
  const has = (re: RegExp) => a.tasks.some((t) => re.test(t.label));
  const extra: AppTask[] = [];
  if (!has(/account|register|sign up/i)) extra.push({ id: "account", kind: "account", label: "Make an account on the application site", detail: "Most forms save as you go once you're signed in. Use an email you check.", done: false });
  return extra;
}

/** The whole application as plain text, for copying or saving. */
export function applicationText(a: Application, company: string): string {
  const head = `${a.programme || "Application"}${a.funder ? ` (${a.funder})` : ""}\n${company}\n${a.url ? `${a.url}\n` : ""}`;
  let section = "";
  const body = a.questions
    .map((q) => {
      const s = q.section && q.section !== section ? `\n== ${(section = q.section)} ==\n\n` : "";
      const ans = q.kind === "you" ? `(Fill in yourself${q.note ? `: ${q.note}` : ""})` : q.answer;
      return `${s}${q.question}${q.limit ? ` (max ${q.limit.n} ${q.limit.unit === "chars" ? "characters" : "words"})` : ""}\n${ans}\n`;
    })
    .join("\n");
  const tasks = a.tasks.length ? `\n== Also needed ==\n\n${a.tasks.map((t) => `[${t.done ? "x" : " "}] ${t.label}${t.detail ? `: ${t.detail}` : ""}`).join("\n")}\n` : "";
  const video = a.video?.parts.length
    ? `\n== ${a.video.seconds}-second video script ==\n\n${a.video.parts.map((p) => `${p.from}-${p.to}s  SAY: ${p.say}\n        SHOW: ${p.show}`).join("\n")}\n`
    : "";
  return `${head}\n${body}${tasks}${video}`;
}
