"use client";

import Link from "next/link";
import { ago, Alarm, day, LoadFailed, pounds, Tile, useAdminData } from "@/components/admin";
import { Loading, PageHeader } from "@/components/ui";
import type { Brief } from "@/lib/admin";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning." : h < 18 ? "Good afternoon." : "Good evening.";
}

export default function TodayPage() {
  const { data: b, failed, load } = useAdminData<Brief>("/api/admin/brief");
  if (failed && !b) return <LoadFailed retry={() => void load()} />;
  if (!b) return <Loading lines={["Checking what came in overnight…", "Checking nothing broke…"]} />;
  const m = b.muse;

  return (
    <div>
      <PageHeader eyebrow="The last 24 hours" title={greeting()} />
      <Alarm problems={b.problems} lastWork={b.lastWork} />

      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="New funding" value={b.newCount} note={`${b.openCount.toLocaleString("en-GB")} open in total`} />
        <Tile label="From Muse" value={m.added} note={m.cameIn ? `${m.cameIn} came in: ${m.added} new, ${m.known} already saved, ${m.leftOut} left out` : "Nothing came in."} />
        <Tile label="Founders" value={b.founders.total} note={`${b.founders.joinedThisWeek} joined and ${b.founders.activeThisWeek} active this week`} />
        <Tile label="Claude's cost today" value={pounds(b.costToday)} note={<Link href="/admin/costs" className="underline underline-offset-2 hover:text-ink">See costs</Link>} />
      </div>

      <section className="mt-10">
        <h2 className="mb-3 font-display text-xl font-semibold">What I found</h2>
        {b.newFunding.length === 0 ? (
          <div className="card p-5 text-sm text-ink-600">
            Nothing new in the last 24 hours. Seen something good yourself? <Link href="/admin/add" className="font-medium text-ink underline underline-offset-2">Add a grant</Link>.
          </div>
        ) : (
          <ul className="card divide-y divide-ink-100">
            {b.newFunding.map((f) => (
              <li key={`${f.title}${f.url}`} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="min-w-0">
                  {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline-offset-2 hover:underline">{f.title}</a> : <p className="font-semibold">{f.title}</p>}
                  {f.org && <p className="text-sm text-ink-400">{f.org}</p>}
                </div>
                <span className="shrink-0 text-sm text-ink-600">{f.deadline ? `Closes ${day(f.deadline)}` : "No closing date given"}</span>
              </li>
            ))}
          </ul>
        )}
        {b.newCount > b.newFunding.length && <p className="mt-2 text-[13px] text-ink-400">The {b.newFunding.length} biggest of {b.newCount}.</p>}
        {b.lastWork && b.problems.length > 0 && <p className="mt-2 text-[13px] text-ink-400">I last worked {ago(b.lastWork)}.</p>}
      </section>
    </div>
  );
}
