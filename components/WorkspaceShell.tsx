"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { PartnerProvider } from "@/components/partner";
import { SignIn } from "@/components/SignIn";
import { Loading } from "@/components/ui";
import { UpgradeModal } from "@/components/UpgradeModal";
import { useWorkspace, WorkspaceProvider } from "@/lib/store";
import { unfilled } from "@/lib/templates";
import type { Workspace } from "@/lib/types";

const NAV = [
  { href: "/workspace", label: "Your plan" },
  { href: "/workspace/scout", label: "Who fits" },
  { href: "/workspace/pitch", label: "Pitch pack" },
  { href: "/workspace/outreach", label: "Outreach" },
];

/** Which legs of the journey are done. Drives the climb line in the nav. */
function journey(ws: Workspace) {
  return [
    !!ws.briefing,
    ws.outreach.length > 0,
    ws.outreach.some((o) => o.body.trim().length >= 40 && unfilled(`${o.subject}\n${o.body}`).length === 0),
    ws.outreach.some((o) => o.status === "Sent / Applied" || o.status === "Reply / Meeting"),
  ];
}

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { isPro, openUpgrade, ws, config, ready, auth, email, signOut } = useWorkspace();
  const queued = ws.outreach.length;
  const done = journey(ws);
  const doneCount = done.filter(Boolean).length;

  // Bump the outreach badge whenever something new lands in it.
  const [bump, setBump] = useState(0);
  const prevQueued = useRef(queued);
  useEffect(() => {
    if (ready && queued > prevQueued.current) setBump((b) => b + 1);
    prevQueued.current = queued;
  }, [queued, ready]);

  // With accounts on, the workspace is behind sign-in.
  if (config.accounts && auth === "signed_out") return <SignIn />;
  if (auth === "checking")
    return (
      <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
        <Loading />
      </div>
    );

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-30 border-b border-ink-100 bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Logo href="/workspace" />
          <div className="flex items-center gap-3">
            {!config.accounts && <span className="hidden text-xs text-ink-400 md:inline">Saved in this browser</span>}
            {config.accounts && email && (
              <span className="flex items-center gap-2 text-xs text-ink-400">
                <span className="hidden md:inline">{email}</span>
                <button className="underline-offset-2 hover:text-ink hover:underline" onClick={() => void signOut()}>Sign out</button>
              </span>
            )}
            {isPro ? (
              <span className="chip bg-mint-50 text-mint-700">Pro</span>
            ) : (
              <button className="btn-primary !px-4 !py-2 text-[13px]" onClick={() => openUpgrade()}>Upgrade</button>
            )}
          </div>
        </div>
        <nav className="relative mx-auto max-w-6xl px-5 sm:px-8" aria-label="Your journey">
          <div className="flex gap-1 overflow-x-auto">
            {NAV.map((n, k) => {
              const active = n.href === "/workspace" ? path === "/workspace" : path.startsWith(n.href);
              const complete = ready && done[k];
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`group flex shrink-0 items-center gap-2 px-3 py-3 text-sm transition-colors ${active ? "font-medium text-ink" : "text-ink-400 hover:text-ink"}`}
                >
                  <span
                    className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold transition-all duration-300 ${
                      complete ? "bg-mint text-white" : active ? "bg-ink text-white" : "bg-ink-100 text-ink-400 group-hover:bg-ink-200"
                    }`}
                  >
                    {complete ? (
                      <svg key="t" viewBox="0 0 20 20" className="anim-pop h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                    ) : (
                      k + 1
                    )}
                  </span>
                  {n.label}
                  {n.href === "/workspace/outreach" && queued > 0 && (
                    <span key={bump} className={`chip bg-ink text-white ${bump ? "anim-bump" : ""}`}>{queued}</span>
                  )}
                  <span className="sr-only">{complete ? "(done)" : ""}</span>
                </Link>
              );
            })}
          </div>
          {/* The climb: a thin line under the nav that fills as the journey progresses. */}
          <div className="absolute inset-x-5 bottom-0 h-[2px] bg-ink-100 sm:inset-x-8" aria-hidden>
            <div className="h-full origin-left rounded-full bg-mint transition-transform duration-700" style={{ transform: `scaleX(${ready ? doneCount / 4 : 0})`, transitionTimingFunction: "var(--ease-climb)" }} />
          </div>
        </nav>
      </header>
      <main key={path} className="anim-rise-sm mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">{children}</main>
      <footer className="no-print mx-auto max-w-6xl px-5 pb-24 text-xs text-ink-400 sm:px-8">
        Practical guidance, not regulated financial or tax advice. Check every name, amount and deadline on the funder&apos;s own site before you rely on it.{ws.targets.some((t) => t.illustrative) ? " Profiles marked as examples are illustrative." : ""}{" "}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</Link> ·{" "}
        <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>
      </footer>
      <UpgradeModal />
    </div>
  );
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProvider>
      <PartnerProvider>
        <Shell>{children}</Shell>
      </PartnerProvider>
    </WorkspaceProvider>
  );
}
