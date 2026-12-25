/**
 * The search alarm. In December 2026 every page read failed for three weeks while every job
 * still said "done", so this looks at what was SAVED, never at what finished.
 * The admin area shows it, and the gardener emails the admins (at most once a day) when it is serious.
 */
import { Resend } from "resend";
import { spending } from "../claude-usage";
import type { Queryable } from "./db";

export type Problem = { level: "red" | "amber"; title: string; detail: string };

/** What the checks look at. Split out so the rules can be tested without a database. */
export type Signals = {
  /** Hours since any overnight job finished. Null if none ever has. */
  hoursSinceWork: number | null;
  /** Pages sent to Claude since the start of yesterday, and how many of them gave us something. */
  pagesRead: number;
  pagesWithFinds: number;
  /** Pages that gave us something in the last 6 hours: a fault that is already fixed stops the alarm. */
  recentFinds: number;
  /** Days since a new programme was saved. Null if there are none. */
  daysSinceNew: number | null;
  /** Page reads waiting to be tried again after an error, and the commonest error. */
  failing: number;
  commonError: string | null;
  /** Days since Muse last sent a find. Null if it never has. */
  daysSinceMuse: number | null;
};

/** A good day saves something from about 7 pages in 10 (4 December 2026: 137 of 194). The broken weeks saved from none. */
const MIN_SHARE = 0.2;
const MIN_PAGES = 20;

export function problemsIn(s: Signals): Problem[] {
  const out: Problem[] = [];
  if (s.hoursSinceWork !== null && s.hoursSinceWork > 26) {
    out.push({ level: "red", title: "My overnight search has stopped", detail: `Nothing has run for ${Math.floor(s.hoursSinceWork)} hours. It should run at least once a day.` });
  }
  if (s.pagesRead >= MIN_PAGES && s.pagesWithFinds / s.pagesRead < MIN_SHARE && s.recentFinds < 5) {
    out.push({ level: "red", title: "I'm reading pages but saving almost nothing", detail: `Since yesterday I read ${s.pagesRead} pages and saved funding from ${s.pagesWithFinds}. On a good day it's about 7 in every 10, so something is broken.` });
  }
  if (s.daysSinceNew !== null && s.daysSinceNew >= 3) {
    out.push({ level: s.daysSinceNew >= 7 ? "red" : "amber", title: `No new funding for ${s.daysSinceNew} days`, detail: "Founders are only seeing what I found before that." });
  }
  if (s.failing >= 20) {
    out.push({ level: "amber", title: `${s.failing} pages are stuck`, detail: `I'll keep retrying them.${s.commonError ? ` The usual reason: ${s.commonError}` : ""}` });
  }
  if (s.daysSinceMuse !== null && s.daysSinceMuse >= 3) {
    out.push({ level: "amber", title: `Muse has been quiet for ${s.daysSinceMuse} days`, detail: "It normally sends finds every day. Check that its scheduled job is still on." });
  }
  return out.sort((a, b) => Number(b.level === "red") - Number(a.level === "red"));
}

export async function readSignals(q: Queryable): Promise<Signals> {
  const { rows } = await q.query<Record<keyof Signals, string | null>>(
    `with finds as (
       select distinct f.source_id, max(f.observed_at) as at from facts f
        where f.extracted_by like 'claude%' and f.field <> 'profile' and f.observed_at >= current_date - 1 and f.source_id is not null
        group by f.source_id),
     failing as (
       select last_error from work_queue where done_at is null and last_error is not null and attempts < max_attempts
         and kind in ('read_page', 'recheck') and last_error not like 'no search allowance%' and last_error not like 'daily Claude cap%')
     select (select extract(epoch from now() - max(done_at)) / 3600 from work_queue) as "hoursSinceWork",
            (select coalesce(sum(calls), 0) from provider_usage where provider = 'claude_extract' and day >= current_date - 1) as "pagesRead",
            (select count(*) from finds) as "pagesWithFinds",
            (select count(*) from finds where at > now() - interval '6 hours') as "recentFinds",
            (select floor(extract(epoch from now() - max(created_at)) / 86400) from programmes) as "daysSinceNew",
            (select count(*) from failing) as failing,
            (select left(last_error, 160) from failing group by last_error order by count(*) desc limit 1) as "commonError",
            (select floor(extract(epoch from now() - max(at)) / 86400) from (select max(created_at) as at from social_leads union all select max(created_at) from inbound_emails where kind = 'radar') m) as "daysSinceMuse"`);
  const r = rows[0];
  const num = (v: string | null) => (v === null ? null : Number(v));
  return {
    hoursSinceWork: num(r.hoursSinceWork), pagesRead: Number(r.pagesRead), pagesWithFinds: Number(r.pagesWithFinds), recentFinds: Number(r.recentFinds),
    daysSinceNew: num(r.daysSinceNew), failing: Number(r.failing), commonError: r.commonError, daysSinceMuse: num(r.daysSinceMuse),
  };
}

/** What's wrong right now. A search the admin stopped is not a fault, so it says that instead. */
export async function findProblems(q: Queryable): Promise<Problem[]> {
  const mode = await spending();
  if (mode !== "on") return [{ level: "amber", title: "You've paused the searching", detail: "Nothing new will be found until you turn it back on, on the Costs page." }];
  return problemsIn(await readSignals(q));
}

/** Emails the admins about serious problems, at most once every 20 hours. */
export async function emailAlarm(q: Queryable, log: (m: string) => void): Promise<void> {
  const red = (await findProblems(q)).filter((p) => p.level === "red");
  if (!red.length) return;
  log(`ALARM: ${red.map((p) => p.title).join("; ")}`);
  const to = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  const key = process.env.AUTH_RESEND_KEY || process.env.RESEND_API_KEY || "";
  const from = process.env.EMAIL_FROM || "";
  if (!to.length || !key || !from) return;
  // Claimed before sending, so two runs at once can't both email.
  const claim = await q.query(
    `insert into app_settings (key, value) values ('alarm_emailed', $1)
     on conflict (key) do update set value = excluded.value, updated_at = now() where app_settings.updated_at < now() - interval '20 hours'
     returning key`, [red[0].title]);
  if (!claim.rows.length) return;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://fundpatnr.com").replace(/\/$/, "");
  const text = `${red.map((p) => `${p.title}\n${p.detail}`).join("\n\n")}\n\nSee it in your admin area: ${appUrl}/admin\n\nI'll email again tomorrow if it's still broken.`;
  const r = await new Resend(key).emails.send({ from, to, subject: `FundPatnr needs a look: ${red[0].title.toLowerCase().replace(/^i'm/, "I'm")}`, text });
  if (r.error) {
    await q.query(`delete from app_settings where key = 'alarm_emailed'`);
    throw new Error(r.error.message);
  }
  log("alarm emailed to the admins");
}
