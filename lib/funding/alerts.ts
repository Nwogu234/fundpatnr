/**
 * Missed opportunities and funding alerts.
 *
 * Missed: grants and programmes Claude judged a good fit for this founder whose round has
 * closed. Free founders see them as a teaser; most of them come back (many run every year
 * or twice a year), so knowing about them early is how you're ready next time.
 *
 * Alerts (Pro): a founder watches a programme. Once a day FundPatnr checks it and emails
 * them (through Resend, which already sends sign-in emails) when:
 *   - a closed round opens again,
 *   - a deadline is 14 days away, and again at 3 days.
 * Watched programmes that are closed get their page re-read every few days, so a new round
 * is noticed even if it wasn't on the founder's list.
 */
import { Resend } from "resend";
import { ACCOUNT_BUSINESSES } from "../businesses";
import type { Queryable } from "./db";
import { enqueue } from "./db";

/** Fit (0 to 100) a closed programme needed for this founder to count as a good one they missed. */
const MISSED_MIN_FIT = 45;
/** Alerts a Pro founder can keep at once, across all their businesses. */
export const MAX_ALERTS = 25;
/** Days before a deadline that reminders go out. */
const REMIND_DAYS = [14, 3] as const;

export type Missed = {
  id: string; name: string; org: string | null; url: string | null; summary: string | null;
  closedOn: string | null; recurs: string | null; fit: number | null; why: string | null; watching: boolean;
};

export type Alert = {
  id: string; name: string; url: string | null; status: string; deadline: string | null; opensAt: string | null;
  recurs: string | null; createdAt: string; lastEmailAt: string | null; lastEmail: string | null;
};

const programmeId = (targetId: string) => targetId.match(/^programme-([0-9a-f-]{36})$/i)?.[1] ?? null;

/** Good-fit programmes whose round has closed, best fit first, newest closing first. */
export async function listMissed(q: Queryable, workspaceId: string, limit = 30): Promise<Missed[]> {
  const { rows } = await q.query<Missed>(
    `select p.id::text as id, p.title as name, f.name as org, p.url, p.summary, p.deadline::text as "closedOn", p.recurs,
            fc.fit, fc.notes[1] as why,
            exists (select 1 from funding_alerts a where a.workspace_id = $1 and a.programme_id = p.id) as watching
       from programmes p
       left join funders f on f.id = p.funder_id
       left join fit_checks fc on fc.workspace_id = $1 and fc.target_id = 'programme-' || p.id::text
      where (p.status = 'closed' or p.deadline < current_date)
        and ((fc.fit >= $2 and fc.eligible <> 'no')
             or (fc.target_id is null and exists (select 1 from scout_hits h where h.workspace_id = $1 and h.entity_type = 'programme' and h.entity_id = p.id::text)))
      order by fc.fit desc nulls last, p.deadline desc nulls last
      limit $3`,
    [workspaceId, MISSED_MIN_FIT, limit],
  );
  return rows;
}

export async function listAlerts(q: Queryable, workspaceId: string): Promise<Alert[]> {
  const { rows } = await q.query<Alert>(
    `select p.id::text as id, p.title as name, p.url, p.status, p.deadline::text as deadline, p.opens_at::text as "opensAt", p.recurs,
            a.created_at as "createdAt", a.last_email_at as "lastEmailAt", a.last_email as "lastEmail"
       from funding_alerts a join programmes p on p.id = a.programme_id
      where a.workspace_id = $1 order by a.created_at desc`,
    [workspaceId],
  );
  return rows;
}

/** Starts watching a programme. Returns false when the founder already watches the most allowed. */
export async function addAlert(q: Queryable, workspaceId: string, targetId: string): Promise<"ok" | "full" | "not_programme"> {
  const id = programmeId(targetId);
  if (!id) return "not_programme";
  const { rows } = await q.query<{ n: number }>(`select count(*)::int as n from funding_alerts where workspace_id in ${ACCOUNT_BUSINESSES}`, [workspaceId]);
  if ((rows[0]?.n ?? 0) >= MAX_ALERTS) return "full";
  const r = await q.query(
    `insert into funding_alerts (workspace_id, programme_id, seen_status, seen_deadline)
     select $1, p.id, case when p.status in ('closed', 'upcoming') or p.deadline < current_date then 'closed' else 'open' end, p.deadline
       from programmes p where p.id = $2::uuid
     on conflict (workspace_id, programme_id) do nothing
     returning id`,
    [workspaceId, id],
  );
  if (r.rows.length) return "ok";
  const known = await q.query(`select 1 from funding_alerts where workspace_id = $1 and programme_id = $2::uuid`, [workspaceId, id]);
  return known.rows.length ? "ok" : "not_programme";
}

export async function removeAlert(q: Queryable, workspaceId: string, targetId: string): Promise<void> {
  const id = programmeId(targetId) ?? programmeId(`programme-${targetId}`);
  if (id) await q.query(`delete from funding_alerts where workspace_id = $1 and programme_id = $2::uuid`, [workspaceId, id]);
}

/* ------------------------------------------------------------- daily check */

type Due = {
  alert_id: string; email: string | null; plan: string; business: string | null; programme: string; url: string | null; status: string;
  deadline: string | null; opens_at: string | null; seen_status: string; seen_deadline: string | null; reminded: number[];
};

function fmt(d: string): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

const daysUntil = (d: string) => Math.round((new Date(`${d}T00:00:00Z`).getTime() - Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())) / 86_400_000);

/** A round that is announced but not open yet counts as closed, so the founder hears when it opens. */
const isOpenNow = (status: string) => status !== "closed" && status !== "upcoming";

/** What to tell the founder about one watched programme today, if anything. */
export function whatToSay(d: Pick<Due, "status" | "deadline" | "seen_status" | "seen_deadline" | "reminded">): { kind: "opened" | "reminder"; days?: number } | null {
  const openNow = isOpenNow(d.status) && !(d.deadline && daysUntil(d.deadline) < 0);
  // A new round: it was closed when last seen, or it has a later deadline than the round we saw.
  if (openNow && (d.seen_status === "closed" || (d.deadline && d.seen_deadline && d.deadline > d.seen_deadline))) return { kind: "opened" };
  if (openNow && d.deadline) {
    const left = daysUntil(d.deadline);
    const due = REMIND_DAYS.filter((n) => left <= n && !d.reminded.includes(n));
    if (due.length) return { kind: "reminder", days: left };
  }
  return null;
}

function emailFor(name: string, url: string | null, say: { kind: "opened" | "reminder"; days?: number }, deadline: string | null, appUrl: string, business: string | null) {
  const link = url ? `<p><a href="${url}">Open ${escapeHtml(name)}'s page</a></p>` : "";
  const subject = say.kind === "opened"
    ? `${name} is open for applications`
    : say.days! <= 0 ? `${name} closes today` : `${name} closes in ${say.days} day${say.days === 1 ? "" : "s"}`;
  const lead = say.kind === "opened"
    ? `Good news: ${name}, which you asked me to watch${business ? ` for ${business}` : ""}, is open again${deadline ? `. Applications close on ${fmt(deadline)}` : ""}.`
    : `A reminder${business ? ` for ${business}` : ""}: ${name} closes on ${fmt(deadline!)}. If you're applying, now is the time to finish it.`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:520px">
<p>${escapeHtml(lead)}</p>${link}
<p>Your pitch pack and grant answers are ready to reuse in <a href="${appUrl}/workspace/pitch">FundPatnr</a>, so you don't start from a blank page.</p>
<p style="color:#64748b;font-size:13px">You're getting this because you set an alert in FundPatnr. Turn it off any time on your <a href="${appUrl}/workspace/scout/missed">watchlist</a>.</p>
</div>`;
  const text = `${lead}\n${url ? `\n${url}\n` : ""}\nYour pitch pack and grant answers are ready to reuse: ${appUrl}/workspace/pitch\n\nYou set this alert in FundPatnr. Turn it off on your watchlist: ${appUrl}/workspace/scout/missed`;
  return { subject, html, text };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Runs once a day (from the gardener). Emails Pro founders about watched programmes that
 * opened or are about to close, and queues re-reads of watched programmes that are closed.
 */
export async function checkAlerts(q: Queryable, log: (m: string) => void): Promise<{ sent: number }> {
  // Closed programmes someone watches: re-read their page every 3 days, to catch the next round.
  const stale = await q.query<{ url: string }>(
    `select distinct p.url from funding_alerts a join programmes p on p.id = a.programme_id
      where p.url is not null and (p.status in ('closed', 'upcoming') or p.deadline < current_date) and (p.last_verified_at is null or p.last_verified_at < now() - interval '3 days')
      limit 40`);
  for (const r of stale.rows) await enqueue(q, "recheck", { url: r.url }, { dedupeKey: `read:${r.url}`, priority: 70 });

  const key = process.env.AUTH_RESEND_KEY || process.env.RESEND_API_KEY || "";
  const from = process.env.EMAIL_FROM || "";
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://fundpatnr.com").replace(/\/$/, "");
  const { rows } = await q.query<Due>(
    `select a.id::text as alert_id, u.email, acct.plan,
            case when exists (select 1 from workspaces o where o.parent_id = acct.id and o.archived_at is null)
                 then coalesce(nullif(trim(w.data->'profile'->>'name'), ''), nullif(trim(w.data->'intake'->>'companyName'), '')) end as business,
            p.title as programme, p.url, p.status, p.deadline::text as deadline, p.opens_at::text as opens_at,
            a.seen_status, a.seen_deadline::text as seen_deadline, a.reminded
       from funding_alerts a
       join programmes p on p.id = a.programme_id
       join workspaces w on w.id = a.workspace_id
       join workspaces acct on acct.id = coalesce(w.parent_id, w.id)
       left join users u on u.id = acct.user_id
      where w.archived_at is null and (a.checked_at is null or a.checked_at < now() - interval '20 hours')
      limit 500`);
  let sent = 0;
  const resend = key && from ? new Resend(key) : null;
  for (const d of rows) {
    const say = whatToSay(d);
    const openNow = isOpenNow(d.status) && !(d.deadline && daysUntil(d.deadline) < 0);
    let emailed: string | null = null;
    // Alerts are a Pro feature: a lapsed plan keeps the watchlist but gets no emails.
    if (say && d.plan === "pro" && d.email && resend) {
      const m = emailFor(d.programme, d.url, say, d.deadline, appUrl, d.business);
      try {
        const r = await resend.emails.send({ from, to: d.email, subject: m.subject, html: m.html, text: m.text });
        if (r.error) throw new Error(r.error.message);
        emailed = m.subject;
        sent++;
      } catch (e) {
        log(`alert email failed for alert ${d.alert_id}: ${(e as Error).message}`);
        continue; // try again on the next run
      }
    }
    // A new round resets the reminders; a reminder is remembered so it goes out once.
    const reminded = say?.kind === "opened" ? [] : say?.kind === "reminder" ? [...new Set([...d.reminded, ...REMIND_DAYS.filter((n) => say.days! <= n)])] : d.reminded;
    await q.query(
      `update funding_alerts set checked_at = now(), seen_status = $2, seen_deadline = coalesce($3::date, seen_deadline), reminded = $4,
         last_email_at = case when $5::text is null then last_email_at else now() end, last_email = coalesce($5, last_email)
       where id = $1`,
      [d.alert_id, openNow ? "open" : "closed", d.deadline, reminded, emailed],
    );
  }
  log(`alerts: checked ${rows.length}, emailed ${sent}${resend ? "" : " (Resend isn't configured)"}`);
  return { sent };
}
