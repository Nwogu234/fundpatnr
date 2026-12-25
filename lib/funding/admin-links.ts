/**
 * "Paste a link" in the admin area: reads a funding page now, saves what it says, and puts each
 * open programme in front of the founders who could take it. Claude still judges the fit for each
 * founder, as for any other match. The admin can take a page out again, and it stays out.
 */
import { isIP } from "node:net";
import type { Intake } from "../types";
import { moveCodesFor, placesFor, wouldMoveFor } from "./candidates";
import type { Queryable } from "./db";
import { harvestPage, linkHit } from "./harvest";
import { isOfficialLink } from "./radar";

export type SavedOffer = {
  id: string; type: "programme" | "funder"; name: string; summary: string | null; whoCanApply: string | null;
  amount: string | null; deadline: string | null; status: string; equity: boolean | null; quote: string | null;
};
export type LinkResult = { url: string; offers: SavedOffer[]; founders: number };

/** A public web address, tidied. Null for anything else, including addresses inside our own network. */
export function cleanLink(raw: string): string | null {
  const text = raw.trim();
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (isIP(host.replace(/^\[|\]$/g, "")) || !host.includes(".") || /\.(local|internal|localhost)$/.test(host)) return null;
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
  return u.href;
}

const money = (n: string | null) => (n === null ? null : Number(n).toLocaleString("en-GB", { maximumFractionDigits: 0 }));

/** What we hold from this page. */
async function offersFrom(q: Queryable, url: string): Promise<(SavedOffer & { places: string[]; relocate: string[] })[]> {
  const { rows } = await q.query<{
    id: string; type: "programme" | "funder"; name: string; summary: string | null; who: string | null; currency: string | null; min: string | null; max: string | null;
    deadline: string | null; status: string; equity: boolean | null; quote: string | null; places: string[]; relocate: string[];
  }>(
    `with e as (
       select x.entity_type, x.entity_id, min(x.id) as first from sources s join facts x on x.source_id = s.id and x.superseded_at is null
        where s.url = $1 and x.field <> 'deal' and x.entity_type in ('programme', 'funder') group by 1, 2)
     select e.entity_id as id, e.entity_type as type, coalesce(p.title, f.name) as name, coalesce(p.summary, f.summary) as summary, p.eligibility as who,
            coalesce(p.amount_currency, f.cheque_currency) as currency, coalesce(p.amount_min, f.cheque_min) as min, coalesce(p.amount_max, f.cheque_max) as max,
            p.deadline::text, coalesce(p.status, f.status) as status, p.equity_taken as equity,
            (select x.quote from facts x join sources s on s.id = x.source_id where s.url = $1 and x.entity_id = e.entity_id and x.quote is not null and x.superseded_at is null order by x.id limit 1) as quote,
            coalesce(p.invests_in, f.invests_in) as places, coalesce(p.relocate_to, '{}') as relocate
       from e left join programmes p on e.entity_type = 'programme' and p.id::text = e.entity_id
              left join funders f on e.entity_type = 'funder' and f.id::text = e.entity_id
      where coalesce(p.title, f.name) is not null order by e.entity_type desc, e.first limit 12`, [url]);
  return rows.map((r) => {
    const [min, max] = [money(r.min), money(r.max)];
    const amount = !max && !min ? null : `${min && max && min !== max ? `${min} to ${max}` : max ?? min} ${r.currency ?? ""}`.trim();
    return { id: r.id, type: r.type, name: r.name, summary: r.summary, whoCanApply: r.who, amount, deadline: r.deadline, status: r.status, equity: r.equity, quote: r.quote, places: r.places, relocate: r.relocate };
  });
}

/** Whether a programme takes founders from where this founder is, by the same rule the match list uses. */
export function takesFounder(intake: Intake, places: string[], relocate: string[]): boolean {
  const here = placesFor(intake);
  if (relocate.length) return wouldMoveFor(moveCodesFor(intake), relocate) || relocate.some((c) => here.includes(c));
  return !places.length || places.some((p) => here.includes(p));
}

/** Reads the page now and offers what's open on it to the founders it takes. Throws with a plain reason if it can't. */
export async function addLink(q: Queryable, url: string): Promise<LinkResult> {
  if (!isOfficialLink(url)) throw new Error("That's a social post, a short link or a form, not a funder's own page. Open it, find the funder's website, and paste that link instead.");
  // Pasting a link again is how the admin puts back a page they took out: forget the last read, so it is read afresh.
  const back = await q.query(`delete from blocked_pages where url = $1 returning url`, [url]);
  if (back.rows.length) await q.query(`update sources set content_hash = null where url = $1`, [url]);
  const r = await harvestPage(q, url, undefined, 0);
  if (!r.read) throw new Error("I couldn't open that page. It may block automatic readers. Try the programme's main page.");
  const found = await offersFrom(q, url);
  const open = found.filter((o) => o.type === "programme" && (o.status === "open" || o.status === "upcoming"));
  const reached = new Set<string>();
  if (open.length) {
    const { rows } = await q.query<{ id: string; account: string; intake: Intake }>(
      `select id, coalesce(parent_id, id) as account, data->'intake' as intake from workspaces where archived_at is null and coalesce(data->'intake'->>'building', '') <> ''`);
    for (const w of rows) {
      for (const o of open) {
        if (!takesFounder(w.intake, o.places, o.relocate)) continue;
        await linkHit(q, w.id, "programme", o.id, "Picked out by the FundPatnr team", url);
        reached.add(w.account);
      }
    }
  }
  return { url, founders: reached.size, offers: found.map(({ places: _p, relocate: _r, ...o }) => o) };
}

/** Hides everything open from this page from founders, and stops the page being read again. Returns how many programmes. */
export async function takeOut(q: Queryable, url: string): Promise<number> {
  await q.query(`insert into blocked_pages (url) values ($1) on conflict (url) do nothing`, [url]);
  const r = await q.query<{ id: string }>(`update programmes set status = 'unknown', updated_at = now() where url = $1 and status <> 'closed' returning id::text as id`, [url]);
  await q.query(`delete from scout_hits where entity_type = 'programme' and entity_id = any($1::text[])`, [r.rows.map((x) => x.id)]);
  return r.rows.length;
}
