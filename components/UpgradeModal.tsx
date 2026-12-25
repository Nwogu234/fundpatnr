"use client";

import { useEffect, useState } from "react";
import { PartnerMark, usePartner } from "@/components/partner";
import { PRO_APPLICATIONS_A_MONTH } from "@/lib/apply";
import { BUSINESS_LIMITS } from "@/lib/limits";
import { RESEARCH_LIMITS } from "@/lib/research";
import { useWorkspace } from "@/lib/store";

const PRO_FEATURES = [
  "Every matched angel, fund and grant, not just your top 3",
  `Deep research on up to ${RESEARCH_LIMITS.pro} funders a month: who they've funded, how to contact them, and what to put in your application`,
  `Up to ${BUSINESS_LIMITS.pro} businesses on one account, each with its own plan, funding matches, pitch pack and outreach`,
  "Search for funding similar to a grant you already know, once a day",
  `Apply with me on up to ${PRO_APPLICATIONS_A_MONTH} grants a month: each answer drafted, a checklist and your pitch video script`,
  "Email alerts when a grant you choose opens, and before it closes",
  "Unlimited copies and PDF exports of your pitch pack and grant answers",
];

export function UpgradeModal() {
  const { upgradeOpen, upgradeReason, closeUpgrade, ws, update, config } = useWorkspace();
  const [loading, setLoading] = useState(false);
  const { celebrate, say } = usePartner();

  useEffect(() => {
    if (!upgradeOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeUpgrade();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [upgradeOpen, closeUpgrade]);

  if (!upgradeOpen) return null;

  async function checkout() {
    setLoading(true);
    try {
      const r = await fetch(`/api/checkout?workspace=${ws.id}`);
      const { url } = (await r.json()) as { url: string | null };
      if (url) {
        window.location.href = url;
        return;
      }
      // With accounts on, Pro only comes from a real payment (the Stripe webhook).
      if (config.accounts) {
        say("Payments aren't switched on yet, so I can't unlock Pro here. Everything you've done is saved.");
        closeUpgrade();
        return;
      }
      // Demo mode: no STRIPE_CHECKOUT_URL configured.
      update((w) => ({ ...w, plan: "pro" }));
      closeUpgrade();
      celebrate("Pro is on (demo). Every match, more applications, and unlimited exports.", null, true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-4 backdrop-blur-sm sm:items-center"
      style={{ animation: "rise-sm 240ms var(--ease-climb) both" }} onClick={closeUpgrade} role="dialog" aria-modal="true" aria-labelledby="upgrade-title">
      <div className="anim-rise w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="bg-ink px-8 py-7 text-white">
          <div className="flex items-center gap-2.5">
            <PartnerMark size={26} state="live" className="rounded-lg ring-1 ring-white/15" />
            <p className="text-[13px] font-medium text-mint">FundPatnr Pro</p>
          </div>
          <h2 id="upgrade-title" className="mt-2 font-display text-[28px] font-semibold leading-tight tracking-tight">Upgrade to see every match and apply for more grants</h2>
          {upgradeReason && <p className="mt-2 text-sm text-ink-200">{upgradeReason}</p>}
        </div>
        <div className="px-8 py-7">
          <ul className="space-y-3">
            {PRO_FEATURES.map((f) => (
              <li key={f} className="flex gap-3 text-[15px] text-ink-600">
                <svg viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 text-mint" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                {f}
              </li>
            ))}
          </ul>
          <p className="mt-5 text-sm text-ink-400">You can stay on Free. It always includes your funding plan and your top 3 matches, and your drafts stay yours either way.</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button className="btn-accent flex-1" onClick={checkout} disabled={loading}>
              {loading ? "Opening secure checkout…" : config.checkout ? "Upgrade to Pro" : config.accounts ? "Upgrade to Pro" : "Unlock Pro (demo mode)"}
            </button>
            <button className="btn-ghost" onClick={closeUpgrade}>Not now</button>
          </div>
          {!config.checkout && !config.accounts && (
            <p className="mt-3 text-xs text-ink-400">Demo mode: no STRIPE_CHECKOUT_URL is set, so this unlocks Pro locally without payment.</p>
          )}
        </div>
      </div>
    </div>
  );
}
