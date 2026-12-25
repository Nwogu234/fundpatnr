"use client";

import { day, LoadFailed, useAdminData } from "@/components/admin";
import { FounderInsights } from "@/components/admin-insights";
import { Loading, PageHeader } from "@/components/ui";
import type { Founder, Founders, Step } from "@/lib/admin";

const DID: Record<Step, string> = {
  story: "Told me about their business", plan: "Got a funding plan", matches: "Saw their matches", deck: "Got a pitch deck written",
  apply: "Started an application", sent: "Applied or sent a message", reply: "Got a reply",
};
const NEXT: Record<Step, string> = {
  story: "telling me about their business", plan: "getting a plan", matches: "seeing their matches", deck: "getting a pitch deck written",
  apply: "starting an application", sent: "sending anything", reply: "getting a reply",
};
const ORDER = Object.keys(DID) as Step[];
/** Quiet this long with steps left counts as stopped. */
const QUIET = 3;

function where(f: Founder): string {
  if (!f.next) return "Done every step";
  return f.quietDays >= QUIET ? `Stopped before ${NEXT[f.next]}` : `Next: ${NEXT[f.next]}`;
}

export default function FoundersPage() {
  const { data, failed, load } = useAdminData<Founders>("/api/admin/founders");
  if (failed && !data) return <LoadFailed retry={() => void load()} />;
  if (!data) return <Loading lines={["Looking at how far everyone got…"]} />;
  const real = data.list.filter((f) => !f.you);
  const ahead = real.filter((f) => f.done.length >= 4).sort((a, b) => b.done.length - a.done.length || a.quietDays - b.quietDays).slice(0, 3);

  return (
    <div>
      <PageHeader eyebrow="Founders" title="How far each founder has got">
        I only look at which steps they&apos;ve done. What they write, and their documents, stay private to them.
      </PageHeader>

      {real.length === 0 ? (
        <div className="card p-6 text-[15px] leading-relaxed text-ink-600">
          <p className="font-display text-lg font-semibold text-ink">No founders yet, only you.</p>
          <p className="mt-1">When people sign up, this shows how many reach each step and where they stop. Your own account isn&apos;t counted.</p>
        </div>
      ) : (
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-lg font-semibold">Of {real.length} founder{real.length === 1 ? "" : "s"}, how many did each step</h2>
          <ul className="mt-4 space-y-3">
            {ORDER.map((s) => {
              const n = data.reached[s];
              return (
                <li key={s} className="grid grid-cols-[1fr,auto] items-center gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[220px,1fr,72px]">
                  <span className="text-ink-600">{DID[s]}</span>
                  <span className="order-3 col-span-2 h-3 sm:order-none sm:col-span-1" aria-hidden>
                    <span className="block h-full rounded-r bg-mint-600" style={{ width: `${(n / real.length) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums">{n} <span className="text-ink-400">({Math.round((n / real.length) * 100)}%)</span></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {data.neverSignedIn > 0 && (
        <p className="mt-3 text-sm text-ink-600">{data.neverSignedIn} {data.neverSignedIn === 1 ? "person" : "people"} asked for a sign-in link but never opened it.</p>
      )}

      <FounderInsights />

      {ahead.length > 0 && (
        <section className="mt-10 rounded-2xl bg-mint-50 p-5 sm:p-6">
          <h2 className="font-display text-lg font-semibold">Standing out</h2>
          <p className="mt-1 text-sm text-ink-600">The furthest along. Good people to ask what worked.</p>
          <ul className="mt-3 space-y-1.5 text-[15px]">
            {ahead.map((f) => <li key={f.email} className="break-words"><span className="font-medium">{f.email}</span> <span className="text-ink-600">did {f.done.length} of {ORDER.length} steps</span></li>)}
          </ul>
        </section>
      )}

      <h2 className="mb-3 mt-10 font-display text-xl font-semibold">Everyone</h2>
      <ul className="card divide-y divide-ink-100">
        {data.list.map((f) => (
          <li key={f.email} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div className="min-w-0">
              <p className="truncate font-medium">{f.email}{f.you && <span className="ml-2 text-sm font-normal text-ink-400">you</span>}</p>
              <p className="text-sm text-ink-400">Joined {day(f.joined)}, last active {f.quietDays === 0 ? "today" : f.quietDays === 1 ? "yesterday" : `${f.quietDays} days ago`}{f.plan === "pro" && ", on Pro"}</p>
            </div>
            <div className="shrink-0 sm:text-right">
              <p className="text-sm">{where(f)}</p>
              <p className="text-[13px] text-ink-400">{f.done.length} of {ORDER.length} steps</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
