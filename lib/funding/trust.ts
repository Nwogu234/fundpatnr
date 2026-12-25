/**
 * Decides, without a paid search, whether a link from a social post really is the funder's own
 * site. Four free checks, and any one is enough:
 *   1. The address belongs to a government or university, which nobody else can register.
 *   2. FundPatnr already confirmed this site for the same funder in an earlier find.
 *   3. Wikidata lists it as the official website of an organisation with exactly that name.
 *   4. The site's own home page says it is that funder, and the address was registered at least
 *      two years ago. Fake grant sites are usually days or weeks old. This doesn't count when
 *      Wikidata lists a different official website for that name, which points to a lookalike.
 *      Some home pages can't be opened by a program; then the address itself must carry the
 *      whole name and be at least five years old, or part of it and be at least ten.
 * Anything else is "unsure", and the radar then has to find the site in a web search.
 */
import type { Queryable } from "./db";
import { slugify } from "./ingest";
import { allowedByRobots } from "./reader";
import { USER_AGENT } from "./readers/types";

const MIN_AGE_YEARS = 2;
const LONG_STANDING_YEARS = 10;

const GOVERNMENT = /(^|\.)(gov|mil|edu|int|europa\.eu|gc\.ca|admin\.ch|gov\.(scot|wales)|(gov|gob|gouv|govt|gub|mil|edu)\.[a-z]{2}|go\.(ke|jp|kr|id|th|tz|ug|cr)|ac\.(uk|za|nz|jp|in|il|ke|kr|tz|ug|rw|th|id))$/i;
/** Joined onto the country in addresses such as example.co.uk. */
const SECOND_LEVEL = /^(co|com|org|net|gov|gob|gouv|go|ac|edu|or|ne|ltd|plc|web|info|biz|nom)$/i;
const LEGAL = new Set(["the", "of", "and", "for", "in", "de", "la", "inc", "ltd", "llc", "plc", "limited", "gmbh", "corp"]);
const GENERIC = new Set(["foundation", "fund", "funds", "trust", "city", "county", "state", "council", "department", "ministry", "agency", "office", "group", "network", "global", "international", "national", "business", "businesses", "small", "startup", "startups", "grant", "grants", "ventures", "capital", "accelerator", "economic", "development", "community", "association", "company", "bank", "university", "college"]);

export const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "").toLowerCase();

/** apply.fund.org and fund.org are the same organisation's site. */
export function sameSite(a: string, b: string): boolean {
  const [x, y] = [hostOf(a), hostOf(b)];
  return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`);
}

export const isGovernment = (url: string) => GOVERNMENT.test(hostOf(url));

/** The part of an address someone registered: apply.fund.org.uk gives fund.org.uk. */
export function registeredName(host: string): string {
  const parts = host.split(".");
  const n = parts.length > 2 && parts[parts.length - 1].length === 2 && SECOND_LEVEL.test(parts[parts.length - 2]) ? 3 : 2;
  return parts.slice(-n).join(".");
}

export const wordsOf = (text: string) => [...new Set(text.toLowerCase().normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/))].filter(Boolean);

/** True when a home page's title names the funder. One telling word alone isn't enough: then the whole name must be there. */
export function saysItIs(title: string, funder: string): boolean {
  const there = new Set(wordsOf(title));
  const name = wordsOf(funder).filter((w) => !LEGAL.has(w));
  const telling = name.filter((w) => w.length > 1 && !GENERIC.has(w));
  if (telling.length < 2) return telling.length === 1 && name.every((w) => there.has(w));
  return telling.filter((w) => there.has(w)).length / telling.length >= 0.75;
}

/** decaturga.com carries the name of the City of Decatur. */
export const addressNames = (url: string, funder: string) =>
  wordsOf(funder).some((w) => w.length >= 6 && !LEGAL.has(w) && !GENERIC.has(w) && registeredName(hostOf(url)).includes(w));

/**
 * True when a site's address carries the funder's whole name, such as bayer-foundation.com for
 * Bayer Foundation. A listing or news site about the funder doesn't.
 */
export function isFundersSite(url: string, funder: string | null): boolean {
  const name = wordsOf(funder ?? "").filter((w) => !["the", "and", "of", "for", "de", "la"].includes(w)).join("");
  return name.length >= 4 && hostOf(url).split(".").some((part) => part.replace(/-/g, "") === name);
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json, application/rdap+json" }, signal: AbortSignal.timeout(8000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch { return null; }
}

type Entity = {
  labels?: Record<string, { value: string }>; aliases?: Record<string, { value: string }[]>;
  claims?: { P856?: { rank?: string; mainsnak?: { datavalue?: { value?: unknown } } }[] };
};
/** Official websites Wikidata lists for organisations with exactly this name. */
export async function wikidataSites(name: string): Promise<string[]> {
  const api = "https://www.wikidata.org/w/api.php?format=json&";
  const found = await getJson<{ search?: { id: string }[] }>(`${api}action=wbsearchentities&language=en&uselang=en&limit=5&search=${encodeURIComponent(name)}`);
  const ids = (found?.search ?? []).map((s) => s.id).join("|");
  if (!ids) return [];
  const got = await getJson<{ entities?: Record<string, Entity> }>(`${api}action=wbgetentities&props=labels|aliases|claims&ids=${encodeURIComponent(ids)}`);
  const wanted = slugify(name);
  return Object.values(got?.entities ?? {}).flatMap((e) => {
    const names = [...Object.values(e.labels ?? {}), ...Object.values(e.aliases ?? {}).flat()];
    if (!names.some((n) => slugify(n.value) === wanted)) return [];
    return (e.claims?.P856 ?? []).filter((c) => c.rank !== "deprecated").map((c) => c.mainsnak?.datavalue?.value)
      .filter((v): v is string => typeof v === "string" && URL.canParse(v));
  });
}

/** The biggest registers are asked directly, because rdap.org limits how often it answers. */
const REGISTERS: Record<string, string> = {
  com: "https://rdap.verisign.com/com/v1", net: "https://rdap.verisign.com/net/v1",
  org: "https://rdap.publicinterestregistry.org/rdap", uk: "https://rdap.nominet.uk/uk",
};
/** Years since the address was registered, from the public domain register. Null when it doesn't say. */
export async function yearsRegistered(host: string): Promise<number | null> {
  const name = registeredName(host);
  const register = REGISTERS[name.split(".").pop()!] ?? "https://rdap.org";
  const r = await getJson<{ events?: { eventAction?: string; eventDate?: string }[] }>(`${register}/domain/${name}`);
  const at = Date.parse(r?.events?.find((e) => e.eventAction === "registration")?.eventDate ?? "");
  return Number.isNaN(at) ? null : (Date.now() - at) / (365.25 * 24 * 3600 * 1000);
}

/** The places a home page says whose it is: its title, site name and copyright line. Not the rest of its text, where a listing names every funder. */
export function selfNames(html: string): string[] {
  const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&(copy|#169|#xa9);/gi, "©").replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ");
  return [
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "",
    html.match(/<meta[^>]+property=["']og:site_name["'][^>]*>/i)?.[0].match(/content=["']([^"']*)/i)?.[1] ?? "",
    ...[...text.matchAll(/©.{0,80}/g)].slice(0, 3).map((m) => m[0]),
  ].map((x) => x.trim()).filter(Boolean);
}

/** What the site's home page calls itself. Empty if it can't be opened or sends us to a different site. */
async function homeNames(url: string): Promise<string[]> {
  try {
    const home = new URL("/", url);
    if (!(await allowedByRobots(home))) return [];
    const res = await fetch(home, { headers: { "User-Agent": USER_AGENT, Accept: "text/html" }, signal: AbortSignal.timeout(10000) });
    if (!res.ok || !sameSite(res.url, url)) return [];
    return selfNames((await res.text()).slice(0, 1_000_000));
  } catch { return []; }
}

/** Why the site can be trusted as the funder's own, or null when these checks can't tell. */
export async function whyTrusted(q: Queryable, url: string, funder: string | null): Promise<string | null> {
  if (isGovernment(url)) return "government or university address";
  if (!funder) return null;

  const known = await q.query<{ official_url: string }>(
    `select official_url from social_leads where status in ('added', 'known') and official_url is not null and lower(funder) = lower($1)`, [funder]);
  if (known.rows.some((r) => sameSite(r.official_url, url))) return "confirmed in an earlier find";

  const [listed, names, years] = await Promise.all([wikidataSites(funder), homeNames(url), yearsRegistered(hostOf(url))]);
  if (listed.some((s) => sameSite(s, url))) return "listed on Wikidata as this funder's official site";
  if (listed.length || years === null) return null;
  if (names.some((n) => saysItIs(n, funder)) && years >= MIN_AGE_YEARS) return `its home page names the funder and the address is ${Math.floor(years)} years old`;
  if (years >= 5 && isFundersSite(url, funder)) return `the address is the funder's whole name and is ${Math.floor(years)} years old`;
  if (years >= LONG_STANDING_YEARS && addressNames(url, funder)) return `the address carries the funder's name and is ${Math.floor(years)} years old`;
  return null;
}
