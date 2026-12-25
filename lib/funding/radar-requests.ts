/**
 * Asks Muse to search social media for what founders wanted and the database had too little of.
 * Sends only the kind of business and the country from funding_gaps, never anything about a founder.
 * Muse's finds come back by email like its daily ones and get the same checks (radar.ts).
 * Off until RADAR_REQUESTS_TO holds the address Muse reads.
 */
import { Resend } from "resend";
import type { Queryable } from "./db";

/** Muse says about 5 searches a day fit its plan at no extra cost. */
export const DAILY_REQUESTS = 5;

type Gap = { id: string; business_kind: string; country: string };

function placeName(code: string): string {
  if (!/^[A-Z]{2}$/.test(code) || code === "EU") return code === "GLOBAL" ? "any country" : code;
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; }
}

export function requestEmail(gaps: Pick<Gap, "business_kind" | "country">[]): { subject: string; text: string } {
  const lines = gaps.map((g) => `Kind of business: ${g.business_kind.replace(/\s+/g, " ").trim().slice(0, 60)}\nCountry: ${placeName(g.country)}`);
  return {
    subject: `Funding Radar request (${gaps.length})`,
    text: `Please search for funding for ${gaps.length === 1 ? "this kind of business" : "each of these kinds of business"}, with the same rules as the daily Funding Radar. Email what you find to the usual radar address in the usual format. If you find nothing, there is no need to reply.\n\n${lines.join("\n\n")}\n`,
  };
}

/** Sends the most-asked gaps Muse hasn't had yet, up to the daily limit. Runs from the gardener. */
export async function sendRequests(q: Queryable, log: (m: string) => void): Promise<number> {
  const to = (process.env.RADAR_REQUESTS_TO || "").trim();
  const key = process.env.AUTH_RESEND_KEY || "";
  const from = process.env.EMAIL_FROM || "";
  if (!to || !key || !from) return 0;

  // Marked as sent first, so two runs at once can't send the same request twice.
  const { rows } = await q.query<Gap>(
    `update funding_gaps set sent_at = now() where id in (
       select id from funding_gaps where sent_at is null
        order by asked desc, last_asked_at desc
        limit greatest(0, $1 - (select count(*) from funding_gaps where sent_at > now() - interval '24 hours'))::int
        for update skip locked)
     returning id::text, business_kind, country`,
    [DAILY_REQUESTS],
  );
  if (!rows.length) return 0;
  try {
    const m = requestEmail(rows);
    const r = await new Resend(key).emails.send({ from, to, subject: m.subject, text: m.text });
    if (r.error) throw new Error(r.error.message);
  } catch (e) {
    await q.query(`update funding_gaps set sent_at = null where id = any($1::bigint[])`, [rows.map((r) => r.id)]);
    throw e;
  }
  log(`asked Muse to search for ${rows.length} kinds of business`);
  return rows.length;
}
