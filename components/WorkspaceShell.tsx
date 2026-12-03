"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { UpgradeModal } from "@/components/UpgradeModal";
import { useWorkspace, WorkspaceProvider } from "@/lib/store";

const NAV = [
  { href: "/workspace", step: "1", label: "Ground Your Feet" },
  { href: "/workspace/scout", step: "2", label: "Scout Backers" },
  { href: "/workspace/pitch", step: "3", label: "Pitch & Grant Pack" },
  { href: "/workspace/outreach", step: "4", label: "Outreach Queue" },
];

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { isPro, openUpgrade, ws, config } = useWorkspace();
  const queued = ws.outreach.length;

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-30 border-b border-ink-100 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Logo href="/workspace" />
          <div className="flex items-center gap-2">
            {!config.supabase && <span className="hidden text-xs text-ink-400 md:inline">Saved in this browser</span>}
            {isPro ? (
              <span className="chip bg-mint-50 text-mint-700">Pro</span>
            ) : (
              <button className="btn-accent !py-2 text-xs" onClick={() => openUpgrade()}>Go Pro</button>
            )}
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6" aria-label="Workspace">
          {NAV.map((n) => {
            const active = n.href === "/workspace" ? path === "/workspace" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition ${
                  active ? "border-mint text-ink" : "border-transparent text-ink-400 hover:text-ink"
                }`}
              >
                <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${active ? "bg-ink text-white" : "bg-ink-100 text-ink-600"}`}>{n.step}</span>
                {n.label}
                {n.href === "/workspace/outreach" && queued > 0 && <span className="chip bg-ink-100 text-ink-600">{queued}</span>}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">{children}</main>
      <footer className="no-print mx-auto max-w-6xl px-4 pb-10 text-xs text-ink-400 sm:px-6">
        FundPatnr gives practical guidance, not regulated financial or tax advice. Demo investor and grant profiles are illustrative; always verify before contacting or applying.
      </footer>
      <UpgradeModal />
    </div>
  );
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProvider>
      <Shell>{children}</Shell>
    </WorkspaceProvider>
  );
}
