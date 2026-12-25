"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PartnerMark, PartnerProvider } from "@/components/partner";
import type { Problem } from "@/lib/funding/health";

const NAV = [
  { href: "/admin", label: "Today" },
  { href: "/admin/radar", label: "Radar" },
  { href: "/admin/add", label: "Add a grant" },
  { href: "/admin/founders", label: "Founders" },
  { href: "/admin/funders", label: "Funders" },
  { href: "/admin/costs", label: "Costs" },
];

/** The admin area looks different from a founder's workspace on purpose: a dark bar, so you always know which one you're in. */
export function AdminShell({ email, children }: { email: string; children: ReactNode }) {
  const path = usePathname();
  return (
    <PartnerProvider>
      <div className="min-h-screen">
        <header className="sticky top-0 z-30 bg-ink text-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
            <Link href="/admin" className="flex items-center gap-2.5">
              <PartnerMark size={28} className="rounded-lg ring-1 ring-white/20" />
              <span className="font-display text-[19px] font-semibold tracking-[-0.03em]">FundPatnr</span>
              <span className="chip bg-white/15 text-white">Admin</span>
            </Link>
            <div className="flex items-center gap-4 text-[13px]">
              <span className="hidden text-white/60 sm:inline">{email}</span>
              <Link href="/workspace" className="font-medium text-white underline-offset-4 hover:underline">My workspace</Link>
            </div>
          </div>
          <nav className="mx-auto max-w-6xl px-5 sm:px-8" aria-label="Admin">
            <div className="flex overflow-x-auto sm:gap-1">
              {NAV.map((n) => {
                const active = path === n.href;
                return (
                  <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                    className={`shrink-0 border-b-2 px-2 py-3 text-sm sm:px-3 transition-colors ${active ? "border-mint font-medium text-white" : "border-transparent text-white/60 hover:text-white"}`}>
                    {n.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        </header>
        <main key={path} className="anim-rise-sm mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">{children}</main>
      </div>
    </PartnerProvider>
  );
}

/** Loads one admin page's data. */
export function useAdminData<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      setData((await r.json()) as T);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [url]);
  useEffect(() => { void load(); }, [load]);
  return { data, failed, load };
}

export function LoadFailed({ retry }: { retry: () => void }) {
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-ink-600" role="alert">
      I couldn&apos;t load this page.
      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={retry}>Try again</button>
    </div>
  );
}

export function Tile({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="card p-4 sm:p-5">
      <p className="text-sm text-ink-600">{label}</p>
      <p className="mt-1 font-display text-[32px] font-semibold leading-tight tracking-tight">{value}</p>
      {note && <p className="mt-1 text-[13px] leading-snug text-ink-400">{note}</p>}
    </div>
  );
}

/** The search alarm: impossible to miss when something is broken, one quiet line when it isn't. */
export function Alarm({ problems, lastWork }: { problems: Problem[]; lastWork: string | null }) {
  if (!problems.length) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-mint-50 px-5 py-4 text-[15px] text-mint-700">
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
        <span><strong className="font-semibold">Everything is running.</strong>{lastWork && ` I last worked ${ago(lastWork)}.`}</span>
      </div>
    );
  }
  return (
    <div className="space-y-3" role="alert">
      {problems.map((p) => (
        <div key={p.title} className={`flex gap-3.5 rounded-2xl px-5 py-4 ${p.level === "red" ? "bg-red-600 text-white" : "bg-amber-50 text-amber-950"}`}>
          <svg viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M10 3 2.5 16.5h15L10 3ZM10 8.5v3.5M10 14.4v.1" /></svg>
          <div>
            <p className="font-semibold">{p.title}</p>
            <p className={`mt-0.5 text-sm leading-relaxed ${p.level === "red" ? "text-white/90" : "text-amber-900"}`}>{p.detail}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} minutes ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Claude bills in dollars; the admin area shows pounds. Under a penny says so rather than showing £0.00. */
export function pounds(usd: number, rate = 0.76): string {
  const v = usd * rate;
  if (v === 0) return "£0";
  return v < 0.01 ? "under 1p" : v.toLocaleString("en-GB", { style: "currency", currency: "GBP" });
}
