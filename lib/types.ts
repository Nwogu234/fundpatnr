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
}

export type BucketId = "seis_angels" | "grants" | "micro_vc" | "revenue_first";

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
  summary?: InvestorSummary | null;
  deckDesign?: DeckDesign;
  deckVersions?: DeckVersion[];
  grantBrief?: GrantBrief;
  /** What would make Claude's last draft stronger, in the founder's terms. */
  packGaps?: { deck?: string[]; grant?: string[] };
  exportsUsed: number;
  updatedAt: string;
}

export interface AppConfig {
  scoutLive: boolean;
  outreachLive: boolean;
  /** A database is connected, so workspaces live on the server behind sign-in. */
  accounts: boolean;
  /** Sign-in has everything it needs (secret + email sender). */
  signInReady: boolean;
  checkout: boolean;
  ai: boolean; // Claude is configured and accounts are on
}
