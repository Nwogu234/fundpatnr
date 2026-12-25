"use client";

import { LoadFailed, useAdminData } from "@/components/admin";
import { Loading, PageHeader } from "@/components/ui";
import type { Lead } from "@/lib/funding/radar";

const LABEL: Record<Lead["status"], { text: string; tone: string }> = {
  waiting: { text: "Checking", tone: "bg-ink-50 text-ink-600" },
  added: { text: "New, added", tone: "bg-mint-50 text-mint-700" },
  known: { text: "Already had it", tone: "bg-ink-50 text-ink-600" },
  nothing: { text: "Left out", tone: "bg-ink-50 text-ink-400" },
};

export default function RadarPage() {
  const { data, failed, load } = useAdminData<{ leads: Lead[] }>("/api/radar");
  if (failed && !data) return <LoadFailed retry={() => void load()} />;
  if (!data) return <Loading lines={["Looking at what Muse sent…"]} />;
  const { leads } = data;

  return (
    <div>
      <PageHeader eyebrow="Radar" title="Funding Muse found on social media">
        Muse looks through Facebook, Instagram and Threads every day and sends me what it finds. I check each one on the funder&apos;s own site, add the real ones and leave out the rest. You don&apos;t need to do anything here.
      </PageHeader>

      {leads.length === 0 ? (
        <div className="card p-5 text-sm text-ink-600">Nothing yet. Muse&apos;s finds show up here as they arrive.</div>
      ) : (
        <ul className="card divide-y divide-ink-100">
          {leads.map((l) => (
            <li key={l.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-semibold">{l.name}</p>
                {l.funder && <p className="text-sm text-ink-400">{l.funder}</p>}
                {l.cares_about && <p className="mt-1 text-sm text-ink-600">Muse says they care about: {l.cares_about}</p>}
                {l.reason && <p className="mt-1 text-sm text-ink-600">{l.reason}</p>}
                {l.found.length > 0 && <p className="mt-1 text-sm text-ink-600">On the funder&apos;s page: {l.found.join(", ")}</p>}
                <p className="mt-1 flex flex-wrap gap-x-4 text-xs font-medium text-mint-700">
                  {l.official_url && l.status !== "nothing" && <a href={l.official_url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">Funder&apos;s page</a>}
                  {l.post_url && <a href={l.post_url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">The post</a>}
                </p>
              </div>
              <span className={`chip shrink-0 self-start sm:self-center ${LABEL[l.status].tone}`}>{LABEL[l.status].text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
