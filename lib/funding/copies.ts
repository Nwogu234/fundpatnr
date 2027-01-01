/**
 * The same scheme is often saved from several pages: its own, and round-up articles that list it
 * under slightly different names ("Amber Grant", "The Amber Grant for Women (WomensNet)"). These
 * helpers tell which records are copies, and which copy to show: the funder's own page if we have it.
 */

/** Google's redirect links, which nobody outside Google can open. */
export const GOOGLE_REDIRECT = /^https?:\/\/(www\.)?google\.[a-z.]+\/(goto|url)\?/i;

const OFFICIAL_HOST = /(^|\.)(gov|gob|gouv|govt|go|mil|europa)(\.[a-z]{2,3})?$/i;
const ROUNDUP_PATH = /\/(blogs?|articles?|guides?|news|posts?|resources)\/|\b(best|top-\d+)\b|\bgrants?-for-|\bgrants-|-grants\b|\bguide\b/i;
/** A page with this many offers is a list of other people's funding, unless a government runs it. */
const LIST_PAGE_OFFERS = 4;

/**
 * How close a page is to the funder: 3 = a government site, 2 = a site named after the scheme or its
 * funder, 1 = any other page, 0 = an article or list about other people's funding.
 */
export function pageRank(url: string | null, name: string, org: string | null, offersOnPage: number): number {
  if (!url) return 1;
  let u: URL;
  try { u = new URL(url); } catch { return 0; }
  const host = u.hostname.toLowerCase();
  if (OFFICIAL_HOST.test(host)) return 3;
  const site = host.replace(/^www\./, "").split(".").slice(0, -1).join("").replace(/[^a-z0-9]/g, "");
  const named = [org, name].some((n) => {
    const ws = words(n ?? "").filter((w) => !FILLER.has(w));
    return ws.some((w) => w.length > 4 && !COMMON.has(w) && site.includes(w)) || (ws.length > 1 && site.includes(ws.join("")));
  });
  if (named) return 2;
  return offersOnPage >= LIST_PAGE_OFFERS || ROUNDUP_PATH.test(u.pathname) ? 0 : 1;
}

/** Words that don't tell one scheme from another. */
const FILLER = new Set("the a an of and for in to by uk us usa programme program grant scheme award initiative application applications".split(" "));
/** Names made only of these are shared by unrelated schemes ("Small Business Growth Grant"). */
const COMMON = new Set("small business businesse enterprise start up startup growth innovation fund funding loan community development support investment local green digital young youth new early stage seed capital sme creative export productivity accelerator incubator prize competition challenge general global international national founder entrepreneur entrepreneurship women launchpad pitch africa african europe european saudi".split(" "));

const words = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").replace(/\([^)]*\)/g, " ").replace(/\b20\d\d\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));

const bare = (ws: string[]) => {
  const kept = ws.filter((w) => !FILLER.has(w));
  return (kept.length ? kept : ws).join(" ");
};
const nameKey = (name: string) => bare(words(name.replace(/\s+for (women|female founders)$/i, "")));

/**
 * The names a record may be filed under: its own, and its own without the funder's name or initials,
 * so "TEF Entrepreneurship Programme" meets "Tony Elumelu Foundation Entrepreneurship Programme".
 */
function keysOf(c: Copy): string[] {
  const keys = [nameKey(c.name)];
  // "Seed Enterprise Investment Scheme (SEIS)" is also filed as "SEIS".
  const short = c.name.match(/^([^()]+)\(([A-Z]{3,8})\)\s*$/);
  if (short && short[1].trim().split(/\s+/).map((w) => w[0]).join("").toUpperCase() === short[2]) keys.push(short[2].toLowerCase());
  const org = c.org ? words(c.org).filter((w) => !FILLER.has(w)) : [];
  if (org.length) {
    const initials = org.length > 2 ? org.map((w) => w[0]).join("") : "";
    const rest = words(c.name).filter((w) => !FILLER.has(w) && !org.includes(w) && w !== initials);
    if (rest.length) keys.push(`${org.join(" ")} | ${rest.join(" ")}`);
  }
  return keys;
}

export type Copy = { type?: string; name: string; org: string | null; url: string | null; places: string[]; max: number; rank: number };

/** Whether two records that share a name key are one scheme. Plain names need more than the name to agree. */
function sameScheme(key: string, a: Copy, b: Copy): boolean {
  if (a.type !== b.type) return false;
  const open = (c: Copy) => !c.places.length || c.places.includes("GLOBAL");
  if (!open(a) && !open(b) && !a.places.some((p) => b.places.includes(p))) return false;
  // The funder is part of this key, so both sides already agree on it.
  if (key.includes(" | ")) return true;
  if (!key.split(" ").every((w) => COMMON.has(w) || FILLER.has(w))) return true;
  if (a.org && b.org && nameKey(a.org) === nameKey(b.org)) return true;
  return a.max > 0 && a.max === b.max;
}

/** Groups copies of the same scheme, keeping the order of the list. Each group starts with the copy to show. */
export function groupCopies<T>(items: T[], view: (item: T) => Copy): T[][] {
  type Group = { copies: Copy[]; items: T[] };
  const byKey = new Map<string, Set<Group>>();
  const groups: Group[] = [];
  for (const item of items) {
    const c = view(item);
    const keys = keysOf(c);
    let g: Group | undefined;
    for (const key of keys) g ??= [...(byKey.get(key) ?? [])].find((x) => x.copies.some((y) => sameScheme(key, y, c)));
    if (!g) groups.push((g = { copies: [], items: [] }));
    for (const key of keys) byKey.set(key, (byKey.get(key) ?? new Set<Group>()).add(g));
    // The page closest to the funder goes in front.
    if (g.copies.length && c.rank > g.copies[0].rank) { g.copies.unshift(c); g.items.unshift(item); }
    else { g.copies.push(c); g.items.push(item); }
  }
  return groups.map((g) => g.items);
}
