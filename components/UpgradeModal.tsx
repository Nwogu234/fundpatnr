"use client";

import { useEffect, useState } from "react";
import { useWorkspace } from "@/lib/store";

const PRO_FEATURES = [
  "Your full list of scouted investors, angels and grants (not just the top 3)",
  "Unlimited template copies and pitch pack / grant PDF exports",
  "Automated outreach and auto-apply dispatch, with Review or Auto-Pilot",
];

export function UpgradeModal() {
  const { upgradeOpen, upgradeReason, closeUpgrade, ws, update, config } = useWorkspace();
  const [loading, setLoading] = useState(false);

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
      // Demo mode: no STRIPE_CHECKOUT_URL configured.
      update((w) => ({ ...w, plan: "pro" }));
      closeUpgrade();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-4 backdrop-blur-sm sm:items-center" onClick={closeUpgrade} role="dialog" aria-modal="true" aria-labelledby="upgrade-title">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="bg-ink px-7 py-6 text-white">
          <p className="label text-mint">FundPatnr Pro</p>
          <h2 id="upgrade-title" className="mt-2 font-serif text-2xl font-semibold">Get in front of the right backers, faster.</h2>
          {upgradeReason && <p className="mt-2 text-sm text-ink-200">{upgradeReason}</p>}
        </div>
        <div className="px-7 py-6">
          <ul className="space-y-3">
            {PRO_FEATURES.map((f) => (
              <li key={f} className="flex gap-3 text-[15px] text-ink-600">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-mint-50 text-xs font-bold text-mint-700">✓</span>
                {f}
              </li>
            ))}
          </ul>
          <p className="mt-5 text-sm text-ink-400">Your free plan keeps the Ground Your Feet briefing and your top 3 matches, always.</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button className="btn-accent flex-1" onClick={checkout} disabled={loading}>
              {loading ? "Opening secure checkout…" : config.checkout ? "Upgrade with Stripe" : "Unlock Pro (demo mode)"}
            </button>
            <button className="btn-ghost" onClick={closeUpgrade}>Not now</button>
          </div>
          {!config.checkout && (
            <p className="mt-3 text-xs text-ink-400">Demo mode: no STRIPE_CHECKOUT_URL is set, so this unlocks Pro locally without payment.</p>
          )}
        </div>
      </div>
    </div>
  );
}
