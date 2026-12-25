/**
 * Turning a founder's rough words, typed or spoken, into clear professional writing. Shared by the
 * text boxes (lib/use-tidy.ts) and the server (lib/tidy-ai.ts). The rules here don't trust Claude:
 * they compare its version with the original and throw it away, or point at a figure, when they differ.
 */

/** Clean-ups per account, per rolling 30 days. Each costs about a third of a US cent; the cap stops a runaway. */
export const TIDY_LIMITS = { free: 100, pro: 600, admin: 3000 } as const;

/** Longer text is almost always something pasted that was already finished. */
export const TIDY_MAX = 4000;
const MIN_WORDS = 4;

export interface Tidied {
  text: string;
  /** Figures and names for the founder to check: written differently from what they typed, or likely misheard. */
  check: string[];
  /** Figures the founder gave that aren't in the clean version, usually because they corrected themselves. */
  left: string[];
}

/** Names, places and one-word answers have nothing to clean up. */
export const worthTidying = (text: string) => text.length <= TIDY_MAX && text.trim().split(/\s+/).length >= MIN_WORDS;

/** Only capitals, punctuation or spacing differ, so the words are the founder's own. */
export const sameWords = (a: string, b: string) => {
  const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return bare(a) === bare(b);
};

const UNITS: Record<string, number> = { k: 1e3, thousand: 1e3, grand: 1e3, m: 1e6, mn: 1e6, million: 1e6, bn: 1e9, b: 1e9, billion: 1e9 };

/** Every figure in the text, by value, so "80k", "80 thousand" and "£80,000" count as the same one. */
function figures(text: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const m of text.matchAll(/([£$€₦]\s?)?(\d[\d,]*(?:\.\d+)?)(?:\s?(k|thousand|grand|million|mn|m|billion|bn|b)\b)?(\s?%)?/gi)) {
    const n = Number(m[2].replace(/,/g, "")) * (m[3] ? UNITS[m[3].toLowerCase()] : 1);
    if (Number.isFinite(n) && !out.has(n)) out.set(n, m[0].trim().replace(/,$/, ""));
  }
  return out;
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
/** "six" written as "6", or the other way round, isn't worth asking about. Bigger spoken numbers are. */
const spelled = (n: number, text: string) => !!WORDS[n] && new RegExp(`\\b${WORDS[n]}\\b`, "i").test(text) && !/\bhundred\b/i.test(text);

const CURRENCIES: RegExp[] = [/£|\bpounds?\b|\bquid\b|\bgbp\b/i, /\$|\bdollars?\b|\busd\b|\bbucks\b/i, /€|\beuros?\b|\beur\b/i, /₦|\bnaira\b|\bngn\b/i];
const gaps = (s: string) => s.match(/\[[^\]]*\]/g) ?? [];

/**
 * Checks Claude's version against the founder's own words. Null means it can't be trusted, and the
 * founder's words stay as they are.
 */
export function checkTidy(before: string, after: string, unsure: string[] = [], maxLength?: number): Tidied | null {
  const text = after.trim();
  if (!text || (maxLength && text.length > maxLength)) return null;
  // Tidying shortens rough speech. Much longer means something was added.
  if (text.length > before.trim().length * 1.35 + 40) return null;
  // A currency the founder never mentioned, or a [gap] added or lost.
  if (CURRENCIES.some((c) => c.test(text) && !c.test(before))) return null;
  if (gaps(text).sort().join() !== gaps(before).sort().join()) return null;
  // Someone else's words, changed or turned into reported speech.
  if ([...before.matchAll(/["\u201c]([^"\u201c\u201d]+)["\u201d]/g)].some(([, q]) => q.trim().split(/\s+/).length > 2 && !text.includes(q.trim().replace(/[.,]$/, "")))) return null;
  const was = figures(before);
  const now = figures(text);
  const check = [...now].filter(([n]) => !was.has(n) && !spelled(n, before)).map(([, s]) => s);
  for (const u of unsure.map((x) => x.trim())) if (u && u.length <= 60 && text.includes(u) && !check.some((c) => c.includes(u) || u.includes(c))) check.push(u);
  return { text, check: check.slice(0, 5), left: [...was].filter(([n]) => !now.has(n) && !spelled(n, text)).map(([, s]) => s).slice(0, 5) };
}
