/**
 * The social media radar: Meta's Muse agent looks through Facebook, Instagram and Threads once a
 * day and emails what it finds, in a fixed list of labelled lines. This file reads that email.
 * Checking the finds is in lib/funding/radar.ts. Nobody has to do anything by hand.
 */

/** Most finds taken from one email. */
export const MAX_FINDS = 40;

export type Find = {
  name: string;
  funder: string | null;
  officialUrl: string | null;
  postUrl: string | null;
  postedOn: string | null;
  /** Anything Muse flagged as odd, such as a fee to apply. */
  warning: string | null;
  /** What the funder says it wants to see. Muse's reading, not checked. */
  caresAbout: string | null;
};

const LABELS: [RegExp, keyof Find][] = [
  [/^(?:programme|program)(?: name)?\s*:\s*(.*)$/i, "name"],
  [/^run by\s*:\s*(.*)$/i, "funder"],
  [/^official (?:page|link|website)\s*:\s*(.*)$/i, "officialUrl"],
  [/^post(?: link)?\s*:\s*(.*)$/i, "postUrl"],
  [/^posted(?: on)?\s*:\s*(.*)$/i, "postedOn"],
  [/^cares about\s*:\s*(.*)$/i, "caresAbout"],
  [/^warnings?\s*:\s*(.*)$/i, "warning"],
];

const NOTHING = /^(none|n\/?a|no|nothing|not (found|given|stated|available|known)|unknown|-+)?[.\s]*$/i;

/** The first web link in a line, whether it is bare or written as [text](link). */
function linkIn(value: string): string | null {
  const m = value.match(/\]\((https?:\/\/[^\s)]+)\)/i) ?? value.match(/https?:\/\/[^\s<>|"')\]]+/i);
  if (!m) return null;
  try {
    return new URL((m[1] ?? m[0]).replace(/[.,;]+$/, "")).href;
  } catch {
    return null;
  }
}

/** Reads Muse's list. Tolerates bullets, numbering and bold text around the labels. */
export function parseFinds(text: string): Find[] {
  const out: Find[] = [];
  let cur: Find | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\*\*|__|`/g, "").replace(/^[\s>#*•-]+/, "").replace(/^\d+[.)]\s*/, "").trim();
    for (const [re, field] of LABELS) {
      const m = line.match(re);
      if (!m) continue;
      const value = m[1].trim();
      if (field === "name") {
        cur = { name: value.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").slice(0, 200), funder: null, officialUrl: null, postUrl: null, postedOn: null, warning: null, caresAbout: null };
        if (!NOTHING.test(cur.name)) out.push(cur);
      } else if (cur) {
        if (field === "officialUrl" || field === "postUrl") cur[field] = linkIn(value);
        else if (field === "postedOn") cur.postedOn = value.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
        else cur[field] = NOTHING.test(value) ? null : value.slice(0, 300);
      }
      break;
    }
  }
  return out.slice(0, MAX_FINDS);
}
