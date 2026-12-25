/**
 * The social media radar: Meta's Muse agent looks through Facebook, Instagram and Threads
 * with the admin's own login. Its answer arrives by email, or is pasted into /workspace/radar.
 * This file holds the brief Muse is given and reads its answer. It runs in the browser and
 * on the server; checking the finds is in lib/funding/radar.ts.
 */

/** Most finds taken from one paste. */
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

export function museBrief(focus = ""): string {
  const about = focus.replace(/\s+/g, " ").trim().slice(0, 200);
  return `Look through Facebook, Instagram and Threads for funding that founders and small businesses can apply for now or soon.

What I want
- Grants, prizes, competitions, fellowships, incubators, accelerators and government schemes that help startups.
- The best ones first: real money, little or no equity taken, a clear way to apply, and few people talking about it.
- Any country. Look especially for the ones that rarely show up in a web search: local councils, embassies, foundations, universities, company programmes, community funds and first-time programmes.
${about ? `- Focus on: ${about}.\n` : ""}- Posted in the last 30 days, and still open or opening soon.

How to look
- Open each post before you list it. Never list one from memory.
- Search with words founders' organisations use, such as "applications open", "call for applications", "grant for startups", "apply by", "funding for founders", in English, Spanish, Portuguese, French and Arabic.
- Use public posts only: public pages, public profiles of organisations, and public groups. Skip private or closed groups, even ones I am in.
- Don't join, like, follow, comment, message or apply for anything.
- Don't give me the names or contact details of the people who posted. I only want the funding.
- For each one, find the page on the funder's own website. A form, a short link or a WhatsApp number is not the funder's website.

How to answer
List up to 20, best first, in plain text, with a blank line between each. Use exactly these lines:

Programme: the name of the grant or programme
Run by: the organisation giving the money
Official page: the full link on the funder's own website, or "not found"
Post: the full link to the post
Posted: the date as YYYY-MM-DD
Cares about: one sentence on what this funder says it wants to see, from its own website
Warning: "none", or what looks wrong, such as a fee to apply or a request for bank details

If you couldn't search one of the three apps, say which one at the end.`;
}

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

/** Reads Muse's answer. Tolerates bullets, numbering and bold text around the labels. */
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
