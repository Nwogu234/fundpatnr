export type Stage = "idea" | "prototype" | "live" | "revenue";
export type CompanyStatus = "uk_ltd" | "sole_trader" | "pre_inc" | "global";

export interface Intake {
  founderName: string;
  companyName: string;
  building: string; // Q1: what + who pays/uses
  stage: Stage | ""; // Q2
  spend: string; // Q3: first spend of £25k–£100k
  status: CompanyStatus | ""; // Q4
  location: string; // Q4 (city / region)
  ask: number; // amount in GBP they'd like to raise
  /** The same amount in their own money, as they gave it. Ignored once `ask` no longer matches it. */
  askLocal?: { amount: number; currency: string };
  /** The language they want advice in (an id from LANGUAGES). Documents for funders stay in English. */
  speak?: string;
  /** Would they move country for the right funding: "" not asked or no, "anywhere", or places in their words ("Portugal, Latin America"). */
  moveTo?: string;
  /** The kinds of funding they'd like and would rather avoid. Shapes the plan and the order of matches; never shown to funders. */
  prefs?: FundingPrefs;
}

export type FundingType = "accelerator" | "grant" | "angel" | "fund" | "loan" | "customers";

export interface FundingPrefs {
  likes: FundingType[];
  avoids: FundingType[];
  /** Anything they added in their own words. */
  words: string;
}

export type BucketId = "seis_angels" | "grants" | "micro_vc" | "revenue_first" | "accelerators" | "loans";

export interface Bucket {
  id: BucketId;
  name: string;
  plainName: string;
  summary: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  why: string;
  have: boolean;
}

export interface Briefing {
  primary: BucketId;
  secondary: BucketId;
  headline: string;
  why: string[];
  notYet: string;
  nextSteps: string[];
  checklist: ChecklistItem[];
  sectorTags: string[];
  source?: "ai" | "rules"; // who wrote the plan
  /** The order to do things in: what to do now, what unlocks next, and where it leads. */
  path?: RouteStep[];
  /** Things most first-time founders don't know that change their odds (tax reliefs, schemes). */
  insights?: Insight[];
}

export interface RouteStep {
  when: "now" | "next" | "later";
  title: string;
  detail: string;
}

export interface Insight {
  title: string;
  body: string;
}

export type TargetKind = "angel" | "micro_vc" | "grant";
export type Channel = "Direct Cold Email" | "Application Portal" | "Warm Intro / LinkedIn";

export interface Target {
  id: string;
  kind: TargetKind;
  name: string;
  org: string;
  chequeMin: number;
  chequeMax: number;
  stages: Stage[];
  sectors: string[]; // lowercase tags, "any" = generalist
  requiresUkLtd: boolean;
  seis: boolean;
  channel: Channel;
  contact: string; // email (example.com) or portal URL
  thesis: string;
  timing: string;
  illustrative: boolean;
  // filled in by matching
  match?: number;
  fitNotes?: string[];
  notesBy?: "ai" | "rules";
  source?: "demo" | "live";
  /** The page the details were read from, for founders to check. */
  sourceUrl?: string;
  /** When FundPatnr last checked that page. */
  checkedAt?: string;
  /** Why this one fits this founder specifically, from their own search. */
  why?: string[];
  /** Deals that back up the fit: "SkyX · seed · 2025", with the article. */
  evidence?: { label: string; what?: string; url?: string }[];
  /** Found by this founder's own deep search. */
  foundForYou?: boolean;
  /** What the money really is, in words ("Government investment fund", "Grant"), when known. */
  label?: string;
  /** How the record was filed in the funding database (vc, grant, public_finance...). */
  category?: string;
  /** Where it funds founders (ISO codes or regions; empty means anywhere). */
  places?: string[];
  /** Countries the founder would have to move to, to take part (ISO codes). */
  relocateTo?: string[];
  /** The programme helps with a visa or residence permit. */
  visa?: boolean;
  /** Its page says it takes no share of the company. */
  equityFree?: boolean;
  /** A closed round that runs again ("twice a year"): one to get ready for. */
  recurs?: string;
  /** Whether this founder can take this money: yes, after registering a company, or unclear. */
  eligible?: "yes" | "after_incorporating" | "unclear";
  /** Claude has judged this one against the founder's whole profile. */
  judged?: boolean;
  /** Suggested alongside the kind of funding the founder asked for, because that has few good matches or is slow. */
  backup?: boolean;
  /** What the founder and this backer share beyond the practical fit, with the backer's own words. */
  values?: ValuesMatch;
}

export type ValueId = "vision" | "philosophy" | "workStyle" | "beliefs" | "outcomes";

/** The founder's own answers on what they stand for. All optional. */
export type FounderValues = Record<ValueId, string>;

export interface SharedValue {
  id: ValueId;
  /** unknown when either side hasn't said: never a guess. */
  verdict: "aligned" | "partly" | "clash" | "unknown";
  note: string;
  /** The backer's exact words, and the page they're on. */
  quote?: string;
  url?: string;
}

export interface ValuesMatch {
  /** The practical fit before values moved it. */
  fit: number;
  dims: SharedValue[];
  aligned: number;
  partly: number;
  clash: number;
  unknown: number;
}

export type OutreachStatus = "Draft" | "Queued" | "Sent / Applied" | "Reply / Meeting";
export type SendMode = "review" | "autopilot";

/** How Claude (or the founder) sorted a reply from a backer. */
export type ReplyLabel = "interested" | "meeting" | "question" | "not_now" | "pass" | "opt_out" | "auto_reply" | "other";

export interface OutreachReply {
  label: ReplyLabel;
  summary: string;
  nextStep: string;
  receivedAt: string;
  by: "ai" | "founder";
}

export interface OutreachItem {
  id: string;
  targetId: string;
  targetName: string;
  targetOrg: string;
  kind: TargetKind;
  channel: Channel;
  contact: string;
  subject: string;
  body: string;
  mode: SendMode;
  approved: boolean;
  status: OutreachStatus;
  createdAt: string;
  updatedAt: string;
  lastError?: string;
  /** Set on the server when a reply is logged or forwarded; never written by the browser. */
  reply?: OutreachReply;
}

export interface Slide {
  title: string;
  body: string;
  /** Grant answers: the form's question, if it differs from the title, and its word limit. */
  question?: string;
  limit?: number;
  by?: "ai" | "rules";
  /** Deck slides: the one sentence the slide proves, and an optional big number. The body holds the points, one per line. */
  headline?: string;
  stat?: { value: string; label: string };
  /** How the slide is laid out, and which background it uses. Chosen by Claude or the founder. */
  layout?: SlideLayout;
  tone?: SlideTone;
}

export type SlideLayout = "title" | "statement" | "points" | "big_number" | "split" | "quote" | "steps" | "cards";
export type SlideTone = "light" | "dark" | "accent";
export type DeckTheme = "ink" | "forest" | "ocean" | "coral" | "contrast" | "violet";
export type DeckFont = "modern" | "classic" | "bold";

export interface DeckDesign {
  theme: DeckTheme;
  font: DeckFont;
  /** false when the founder picked a preset theme over their own brand colours. */
  useBrand?: boolean;
  /** Filled in at render time from the company profile; never chosen by Claude. */
  brand?: ThemeTokens;
  logo?: string;
}

export interface ThemeTokens {
  name: string;
  dark: string; // dark background
  light: string; // light background
  accent: string; // big numbers, bars, accent backgrounds
  accentInk: string; // accent for small text on a light background (readable)
  soft: string; // tinted panels on light slides
  text: string; // body text on light
  muted: string; // secondary text on light
  onAccent: string; // text on an accent background
}

/** One design round: the deck as Claude (or the founder) left it, and the feedback that led to it. */
export interface DeckVersion {
  id: string;
  round: number;
  createdAt: string;
  feedback?: string;
  design: DeckDesign;
  slides: Slide[];
}

/** The one-page investor summary: the whole business on a page, sent with a first email. */
export interface InvestorSummary {
  tagline: string;
  sections: Slide[];
  by?: "ai" | "rules";
}

/** What the founder tells Claude beyond the four plan answers, so the pitch can be specific. */
export interface PitchFacts {
  origin: string; // the moment this became personal
  person: string; // one real person it's for
  drive: string; // what changes if it works, and why they won't give up
  problem: string; // who has the problem, how often, what it costs them
  solution: string; // how it works, the "oh nice" moment
  traction: string; // numbers, pilots, quotes
  team: string; // why them
  market: string; // who pays, how many, what they spend
  model: string; // pricing, who pays
  competition: string; // alternatives and their edge
  whyNow: string;
  milestone: string; // what's true in 12 months
  notes: string; // anything else, pasted notes or an old deck
}

/** The grant Claude last wrote answers for, so a rewrite keeps the same context. */
export interface GrantBrief {
  programme: string; // name and funder, or "" for general answers
  about: string; // what the programme funds, from Scout or pasted by the founder
  questions: string; // the form's questions as pasted, one per line
}

export interface Workspace {
  id: string;
  plan: "free" | "pro";
  intake: Intake;
  briefing: Briefing | null;
  checklistOverrides: Record<string, boolean>;
  targets: Target[];
  scoutedAt: string | null;
  scoutSource: "demo" | "live" | null;
  outreach: OutreachItem[];
  slides: Slide[] | null;
  grantAnswers: Slide[] | null;
  pitchFacts?: PitchFacts;
  /** What the founder stands for, matched against what backers say about themselves. */
  founderValues?: FounderValues;
  summary?: InvestorSummary | null;
  deckDesign?: DeckDesign;
  deckVersions?: DeckVersion[];
  grantBrief?: GrantBrief;
  /** What would make Claude's last draft stronger, in the founder's terms. */
  packGaps?: { deck?: string[]; grant?: string[] };
  /** What FundPatnr found about the company online, checked by the founder. Used by every step. */
  profile?: CompanyProfile;
  /** Work FundPatnr did for a readiness step ("Help me"), keyed by step id. */
  helpDrafts?: Record<string, HelpDraft>;
  /** Grant and programme applications the founder is working on with FundPatnr ("Apply with me"). */
  applications?: Application[];
  exportsUsed: number;
  updatedAt: string;
}

/** One business on the founder's account, as the switcher shows it. */
export interface BusinessSummary {
  id: string;
  /** Empty until the founder has named it. */
  name: string;
  logoUrl: string;
  color?: string;
  /** The first business on the account. It holds the plan, so it can't be removed. */
  main: boolean;
}

export interface AppConfig {
  scoutLive: boolean;
  /** A database is connected, so workspaces live on the server behind sign-in. */
  accounts: boolean;
  /** Sign-in has everything it needs (secret + email sender). */
  signInReady: boolean;
  checkout: boolean;
  ai: boolean; // Claude is configured and accounts are on
}

/** Where a profile fact came from, so the founder can see what was found and what they typed. */
export type FactSource = "website" | "companies_house" | "linkedin" | "told" | "founder";

/** Everything FundPatnr knows about the company, gathered once and reused everywhere. */
export interface CompanyProfile {
  website: string;
  linkedin: string;
  /** About text the founder pasted from LinkedIn or anywhere else. */
  pastedAbout: string;
  /** What they typed or said about the business in their own words, in any language. */
  said?: string;
  /** What they said they'd spend funding on, to start that question for them. */
  spend?: string;
  name: string;
  oneLiner: string; // what it is and who it's for, in one sentence
  customer: string; // who pays or uses it
  problem: string;
  description: string; // a short paragraph
  traction: string; // users, customers, revenue, pilots, as found
  team: string; // founders and key people
  sector: string;
  logoUrl: string;
  colors: string[]; // brand colours as #rrggbb, most used first
  stageGuess: Stage | "";
  location: string;
  company: {
    status: CompanyStatus | "";
    number: string;
    legalName: string;
    incorporatedOn: string; // YYYY-MM-DD
    active: boolean | null;
    address: string;
    officers: string[];
    sicCodes: string[];
  };
  sources: Partial<Record<string, FactSource>>;
  /** What couldn't be read, in plain English, so the founder knows why a field is empty. */
  notes: string[];
  foundAt: string | null;
  confirmedAt: string | null;
}

/** One Companies House search result, for the founder to pick their company. */
export interface CompanyMatch {
  number: string;
  title: string;
  status: string;
  incorporatedOn: string;
  address: string;
}

export interface HelpDraft {
  title: string;
  text: string;
  /** Short alternatives the founder can pick from (one-liners). */
  options?: string[];
  by: "ai" | "rules";
  createdAt: string;
}

/** How a form field is answered: written by FundPatnr (write, short), picked (choice), or only the founder can fill it (you). */
export type FieldKind = "write" | "short" | "choice" | "you";

/** One question or field on an application form, with FundPatnr's draft answer. */
export interface AppQuestion {
  id: string;
  section: string;
  question: string;
  /** Guidance the form gives under the question, trimmed. */
  hint?: string;
  kind: FieldKind;
  /** Options for a choice field, as the form lists them. */
  options?: string[];
  limit?: { n: number; unit: "words" | "chars" };
  answer: string;
  /** Why this answer was picked (choice fields) or what to watch for. */
  note?: string;
  /** What's missing for a strong answer, each with plain steps to get it. */
  missing?: { what: string; how: string }[];
  by?: "ai" | "rules" | "founder";
  done: boolean;
  /** The founder has put this answer into the funder's own form. */
  pasted?: boolean;
}

export type TaskKind = "document" | "video" | "eligibility" | "deadline" | "account" | "other";

/** Something to have ready besides the written answers: a file, a video, a deadline, an account. */
export interface AppTask {
  id: string;
  kind: TaskKind;
  label: string;
  detail: string;
  done: boolean;
}

export interface VideoScript {
  seconds: number;
  /** What the form says the video must cover, if anything. */
  brief: string;
  parts: { from: number; to: number; say: string; show: string }[];
  tips: string[];
  by: "ai" | "rules";
  createdAt: string;
}

export type ApplicationOutcome = "interview" | "won" | "no";

export interface Application {
  id: string;
  programme: string;
  funder: string;
  /** The grant's page or application page. */
  url: string;
  /** Funding matches card it came from, if any. */
  targetId?: string;
  about: string;
  /** YYYY-MM-DD, when known. */
  deadline?: string;
  deadlineNote?: string;
  /** Where the questions came from. */
  source: "page" | "pasted" | "standard" | null;
  questions: AppQuestion[];
  tasks: AppTask[];
  /** Things to check before spending time on it (e.g. "you must live in Chile for 6 months"). */
  eligibility: string[];
  video?: VideoScript;
  status: "started" | "drafted" | "submitted";
  submittedAt?: string;
  /** What the funder said, once the founder hears back. */
  outcome?: ApplicationOutcome;
  createdAt: string;
  updatedAt: string;
}
