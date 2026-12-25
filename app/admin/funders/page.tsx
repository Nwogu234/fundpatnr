"use client";

import { LoadFailed, useAdminData } from "@/components/admin";
import { countryName, Panel, people } from "@/components/admin-insights";
import { Loading, PageHeader } from "@/components/ui";
import type { FunderPage, FunderScore } from "@/lib/admin-insights";

function verdict(s: FunderScore): { text: string; tone: string } {
  if (s.replied) return { text: s.keen ? "Replies, and was interested" : "Replies", tone: "bg-mint-50 text-mint-700" };
  if (s.quiet) return { text: "Goes quiet", tone: "bg-amber-50 text-amber-900" };
  return { text: "Waiting", tone: "bg-ink-50 text-ink-600" };
}

function deals(s: FunderScore): string {
  if (!s.deals) return "No past deals on record";
  return `${s.deals} past deal${s.deals === 1 ? "" : "s"} on record${s.lastDeal ? `, latest ${new Date(s.lastDeal).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}` : ""}`;
}

function Gaps({ rows, empty }: { rows: { label: string; founders: number; open: number }[]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-ink-600">{empty}</p>;
  return (
    <ul className="divide-y divide-ink-100 text-sm">
      {rows.map((r) => (
        <li key={r.label} className="flex justify-between gap-4 py-2.5">
          <span>{r.label} <span className="text-ink-400">({people(r.founders)})</span></span>
          <span className={r.open < 10 ? "font-medium text-amber-900" : "text-ink-600"}>{r.open} open</span>
        </li>
      ))}
    </ul>
  );
}

export default function FundersPage() {
  const { data, failed, load } = useAdminData<FunderPage>("/api/admin/funders");
  if (failed && !data) return <LoadFailed retry={() => void load()} />;
  if (!data) return <Loading lines={["Looking at who replies…"]} />;

  return (
    <div>
      <PageHeader eyebrow="Funders" title="Which funders reply to your founders">
        From messages founders sent through Outreach. I count what happened, and never show what anyone wrote.
      </PageHeader>

      {data.scores.length === 0 ? (
        <div className="card p-6 text-[15px] leading-relaxed text-ink-600">
          <p className="font-display text-lg font-semibold text-ink">No messages sent yet.</p>
          <p className="mt-1">Once founders contact funders, each one gets a line here: how often it replies, whether it goes quiet for three weeks, and the deals I know it has really paid for. Your own account isn&apos;t counted.</p>
        </div>
      ) : (
        <ul className="card divide-y divide-ink-100">
          {data.scores.map((s) => {
            const v = verdict(s);
            return (
              <li key={s.name} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="min-w-0">
                  <p className="font-medium">{s.name}</p>
                  <p className="text-sm text-ink-400">{deals(s)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-sm">
                  <span className="text-ink-600">{s.replied} of {s.sent} replied</span>
                  <span className={`chip ${v.tone}`}>{v.text}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mb-1 mt-12 font-display text-xl font-semibold">Where funding is thin</h2>
      <p className="mb-4 max-w-2xl text-sm leading-relaxed text-ink-600">The founders you have, next to the open funding I hold for them. Low numbers are where to search next.</p>
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="By country" note="Includes funding open to anyone.">
          <Gaps rows={data.byCountry.map((c) => ({ ...c, label: countryName(c.country) }))} empty="No founders to compare yet." />
        </Panel>
        <Panel title="By kind of business" note="Only funding that names that kind of business.">
          <Gaps rows={data.bySector.map((s) => ({ ...s, label: s.sector[0].toUpperCase() + s.sector.slice(1) }))} empty="No founders to compare yet." />
        </Panel>
      </div>
    </div>
  );
}
