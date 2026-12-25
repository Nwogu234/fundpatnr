/**
 * The five things a founder and a backer can share beyond the practical fit, and how a
 * shared one moves the score. Pure rules with no AI, so the page and the server agree.
 */
import type { FounderValues, SharedValue, ValueId, ValuesMatch } from "./types";

/** `question` uses {business}, replaced with the company's name. Each one must make sense on its own. */
export const VALUES: { id: ValueId; label: string; question: string; why: string; example: string }[] = [
  {
    id: "vision", label: "The change you want to make",
    question: "What problem do you want {business} to solve for your customers or your community?",
    why: "Many funders give money to fix one particular problem. I'll look for funders who want to fix the same one as you.",
    example: "People in my town can't buy fresh bread nearby. I want every neighbourhood to have a bakery within walking distance.",
  },
  {
    id: "philosophy", label: "How you want to grow",
    question: "Do you want {business} to grow slowly using the money it earns, or quickly using money from investors?",
    why: "Some funders only back businesses that grow very fast. Others prefer steady ones. This helps me avoid funders who would push you the wrong way.",
    example: "Slowly. I want to open one shop, make a profit, then use that profit to open the second.",
  },
  {
    id: "workStyle", label: "How you want to work with a funder",
    question: "After a funder gives you money, how much help and contact do you want from them?",
    why: "Some funders give weekly coaching or ask you to attend in person. Others send the money and ask for a short report. I'll look for the kind you want.",
    example: "A call with a mentor once a month. I work on the business full time and can attend training in person.",
  },
  {
    id: "beliefs", label: "What matters to you in business",
    question: "What do you care about most in how {business} is run?",
    why: "Funders often say what they care about, such as fair pay, local jobs or protecting the environment. I'll look for ones who care about the same things. Please leave out religion, politics and health.",
    example: "Paying staff fairly and buying from local farms, even if it costs a little more.",
  },
  {
    id: "outcomes", label: "The results you're aiming for",
    question: "If you got the funding, what would you want {business} to have achieved one year later?",
    why: "Funders want to know what their money will lead to. I'll look for ones who want the results you're aiming for. Numbers help, and a rough guess is fine.",
    example: "Two shops open, six new jobs and 300 regular customers.",
  },
];

/** The question with the company's name in it, or "your business" when there isn't one yet. */
export const questionFor = (question: string, business?: string) => question.replace("{business}", business?.trim() || "your business");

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
