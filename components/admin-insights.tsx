"use client";

import type { ReactNode } from "react";
import { LoadFailed, Tile, useAdminData } from "@/components/admin";
import type { DeckSign, Insights } from "@/lib/admin-insights";
import { HEARD } from "@/lib/origins";

let names: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  try {
    names ??= new Intl.DisplayNames(["en-GB"], { type: "region" });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

const SIGN: Record<DeckSign, [string, string]> = {
  story: ["Filled in their story", "Left their story mostly blank"],
  profile: ["Let me read their website", "Didn't add a website"],
  matches: ["Have funder matches", "Have no funder matches"],
  help: ["Used a “Help me” button", "Never used “Help me”"],
};
const pct = (g: { of: number; wrote: number }) => Math.round((g.wrote / g.of) * 100);
const gbp = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
export const people = (n: number) => `${n} founder${n === 1 ? "" : "s"}`;

export function Panel({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {note && <p className="mt-1 text-sm leading-relaxed text-ink-600">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Rows({ rows, empty }: { rows: { label: string; n: number }[]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-ink-600">{empty}</p>;
  const top = Math.max(...rows.map((r) => r.n));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <span className="flex justify-between gap-4"><span className="text-ink-600">{r.label}</span><span className="tabular-nums">{r.n}</span></span>
          <span className="mt-1.5 block h-2" aria-hidden><span className="block h-full rounded-r bg-mint-600" style={{ width: `${(r.n / top) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

/** Money applied for, where founders come from, and what goes with a finished deck. */
export function FounderInsights() {
  const { data, failed, load } = useAdminData<Insights>("/api/admin/insights");
  if (failed && !data) return <div className="mt-10"><LoadFailed retry={() => void load()} /></div>;
  if (!data) return null;
  const { money, deck } = data;
  return (
    <div className="mt-10 space-y-6">
      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Tile label="Money applied for" value={money.gbp ? `Up to ${gbp(money.gbp)}` : "£0"}
          note={money.unknown ? `${money.unknown} more application${money.unknown === 1 ? "" : "s"} where I don't know the amount` : "The most each grant could pay, added up"} />
        <Tile label="Applications sent" value={money.applications} note={money.applications ? `By ${people(money.founders)}` : "Counted when a founder says they've submitted it"} />
        <Tile label="Replies from funders" value={money.replies} note="To messages sent from Outreach" />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="How they heard about us" note="I ask each founder once, and they can skip it.">
          <Rows rows={data.heard.map((h) => ({ label: HEARD[h.answer] ?? h.answer, n: h.n }))} empty="No answers yet." />
        </Panel>
        <Panel title="Where they sign in from" note="Country only. Someone who travels counts in each country.">
          <Rows rows={data.countries.map((c) => ({ label: countryName(c.country), n: c.n }))} empty="Nobody has signed in since I started counting." />
        </Panel>
      </div>

      <Panel title="What gets a pitch deck finished"
        note={`${people(deck.opened)} opened the pitch pack, ${deck.written} had a deck written, and ${deck.reworked} asked for changes to it.`}>
        {!deck.enough ? (
          <p className="text-sm text-ink-600">I need 10 founders to open the pitch pack before I can compare them. With fewer, any pattern would be luck.</p>
        ) : !deck.signs.length ? (
          <p className="text-sm text-ink-600">Founders are too alike so far to compare.</p>
        ) : (
          <>
            <ul className="divide-y divide-ink-100">
              {deck.signs.map((s) => (
                <li key={s.id} className="grid gap-1 py-3 text-sm sm:grid-cols-2 sm:gap-6">
                  <p>{SIGN[s.id][0]}: <strong className="font-semibold">{pct(s.withIt)}%</strong> got a deck <span className="text-ink-400">({s.withIt.wrote} of {s.withIt.of})</span></p>
                  <p className="text-ink-600">{SIGN[s.id][1]}: <strong className="font-semibold">{pct(s.without)}%</strong> <span className="text-ink-400">({s.without.wrote} of {s.without.of})</span></p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-ink-400">This shows what goes together, not what causes it. Keen founders may simply do more of everything.</p>
          </>
        )}
      </Panel>
    </div>
  );
}
