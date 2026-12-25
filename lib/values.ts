/**
 * The five things a founder and a backer can share beyond the practical fit, and how a
 * shared one moves the score. Pure rules with no AI, so the page and the server agree.
 */
import type { FounderValues, SharedValue, ValueId, ValuesMatch } from "./types";

export const VALUES: { id: ValueId; label: string; question: string; hint: string; example: string }[] = [
  {
    id: "vision", label: "Vision",
    question: "If this works, what looks different in ten years?",
    hint: "For your industry, your customers or your town.",
    example: "Nobody climbs a roof to inspect it any more, and small operators get the work.",
  },
  {
    id: "philosophy", label: "Philosophy",
    question: "How do you think a good business should be built?",
    hint: "Fast or steady, profit early or growth first, open or closed.",
    example: "Get paying customers early, keep costs low, and grow from what they pay.",
  },
  {
    id: "workStyle", label: "Way of working",
    question: "How do you like to work, and what do you want from a backer?",
    hint: "Full time or alongside a job, on your own or with coaching, hands-on or hands-off.",
    example: "Full time, shipping every week, with a mentor who challenges me once a month.",
  },
  {
    id: "beliefs", label: "Beliefs",
    question: "What do you believe about your industry that others get wrong?",
    hint: "Beliefs about business and impact. Leave out religion, politics and health.",
    example: "Safety gets better when local pilots are paid fairly, not when one firm owns the fleet.",
  },
  {
    id: "outcomes", label: "Outcomes",
    question: "What result would you be proud to show a backer in a year?",
    hint: "Jobs, customers, revenue, less waste, lives improved: whatever you'd want to be judged on.",
    example: "500 inspections done, 100 pilots earning, and no roof falls.",
  },
];

export const EMPTY_VALUES: FounderValues = { vision: "", philosophy: "", workStyle: "", beliefs: "", outcomes: "" };

/** Keeps the five answers as short plain strings, whatever the browser sent. */
export function cleanValues(raw: unknown): FounderValues {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...EMPTY_VALUES };
  for (const { id } of VALUES) if (typeof o[id] === "string") out[id] = (o[id] as string).trim().slice(0, 600);
  return out;
}

export const answeredValues = (v?: FounderValues | null) => VALUES.filter(({ id }) => v?.[id]?.trim()).length;

/** Values are only compared when the practical fit is at least this: below it only words overlap. */
export const VALUES_FROM_FIT = 40;
/** 65 and over means "backs this kind of business". Shared values alone can't earn that. */
const STRONG_FIT = 65;
const POINTS: Record<SharedValue["verdict"], number> = { aligned: 3, partly: 1, clash: -5, unknown: 0 };

/** Moves a practical fit score by what the two sides share: up to 15 points either way. */
export function scoreWithValues(fit: number, dims: Pick<SharedValue, "verdict">[]): number {
  if (fit < VALUES_FROM_FIT) return fit;
  const points = Math.max(-15, Math.min(15, dims.reduce((n, d) => n + POINTS[d.verdict], 0)));
  const ceiling = fit < STRONG_FIT ? STRONG_FIT - 1 : Math.max(fit, 98);
  return Math.max(0, Math.min(ceiling, fit + points));
}

export function matchValues(fit: number, dims: SharedValue[]): ValuesMatch {
  const count = (v: SharedValue["verdict"]) => dims.filter((d) => d.verdict === v).length;
  return { fit, dims, aligned: count("aligned"), partly: count("partly"), clash: count("clash"), unknown: count("unknown") };
}
