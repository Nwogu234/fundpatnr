import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";

export const CONTACT_EMAIL = "services@fundpatnr.com";
export const LEGAL_UPDATED = "4 December 2026";

/** Plain, readable layout for the privacy policy and terms. */
export function LegalPage({ title, intro, updated = LEGAL_UPDATED, children }: { title: string; intro: string; updated?: string; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="wrap flex items-center justify-between py-6">
        <Logo />
      </header>
      <main className="wrap max-w-2xl pb-24 pt-6">
        <h1 className="font-display text-4xl font-semibold tracking-[-0.03em]">{title}</h1>
        <p className="mt-3 text-sm text-ink-400">Last updated {updated}</p>
        <p className="mt-6 text-[17px] leading-relaxed text-ink-600">{intro}</p>
        <div className="legal mt-10 space-y-8 text-[15px] leading-relaxed text-ink-600">{children}</div>
      </main>
    </div>
  );
}

export function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-xl font-semibold text-ink">{heading}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export function Mail() {
  return (
    <a className="font-medium text-ink underline underline-offset-2" href={`mailto:${CONTACT_EMAIL}`}>
      {CONTACT_EMAIL}
    </a>
  );
}
