"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BusinessSwitcher } from "@/components/businesses";
import { Logo } from "@/components/Logo";
import { PartnerProvider } from "@/components/partner";
import { PolicyNotice } from "@/components/policy-notice";
import { SignIn } from "@/components/SignIn";
import { Loading } from "@/components/ui";
import { InstallBar } from "@/components/InstallApp";
import { UpgradeModal } from "@/components/UpgradeModal";
import { splitOutreach } from "@/lib/reach";
import { useWorkspace, WorkspaceProvider } from "@/lib/store";

/** Separate tools around one profile, not a numbered journey: no steps, no "finish line". */
const NAV = [
  { href: "/workspace", label: "Home" },
  { href: "/workspace/plan", label: "Funding plan" },
  { href: "/workspace/scout", label: "Funding matches" },
  { href: "/workspace/why-you", label: "Why invest in you" },
  { href: "/workspace/pitch", label: "Pitch pack" },
  { href: "/workspace/documents", label: "Documents" },
  { href: "/workspace/apply", label: "Apply" },
  { href: "/workspace/outreach", label: "Outreach" },
  { href: "/workspace/profile", label: "Profile" },
  { href: "/workspace/talk", label: "Talk" },
];

/** Only the FundPatnr team sees this one. */
const ADMIN_NAV = { href: "/admin", label: "Admin" };

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { isPro, admin, openUpgrade, ws, config, ready, auth, email, signOut } = useWorkspace();
  const queued = splitOutreach(ws).people.filter((o) => o.status === "Draft" || o.status === "Queued").length;

  // Bump the outreach badge whenever something new lands in it.
  const [bump, setBump] = useState(0);
  const prevQueued = useRef(queued);
  useEffect(() => {
    if (ready && queued > prevQueued.current) setBump((b) => b + 1);
    prevQueued.current = queued;
  }, [queued, ready]);

  // On a phone the tabs scroll sideways: keep the current one in view.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = tabs.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar && tab) bar.scrollLeft = tab.offsetLeft - bar.offsetLeft - (bar.clientWidth - tab.clientWidth) / 2;
  }, [path, auth]);

  // With accounts on, the workspace is behind sign-in.
  if (config.accounts && auth === "signed_out") return <SignIn />;
  if (auth === "checking")
    return (
      <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
        <Loading />
      </div>
    );

  // Talk is one screen built for a phone in one hand: no tabs, no footer.
  if (path === "/workspace/talk")
    return (
      <>
        {children}
        <UpgradeModal />
      </>
    );

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-30 border-b border-ink-100 bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Logo href="/workspace" compact={config.accounts} />
            <BusinessSwitcher />
          </div>
          <div className="flex shrink-0 items-center gap-3">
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
        <nav className="mx-auto max-w-6xl px-5 sm:px-8" aria-label="Workspace">
          <div ref={tabs} className="-mb-px flex gap-1 overflow-x-auto">
            {(admin ? [...NAV, ADMIN_NAV] : NAV).map((n) => {
              const active = n.href === "/workspace" ? path === "/workspace" : path.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm transition-colors ${active ? "border-ink font-medium text-ink" : "border-transparent text-ink-400 hover:text-ink"}`}
                >
                  {n.label}
                  {n.href === "/workspace/outreach" && queued > 0 && (
                    <span key={bump} className={`chip bg-ink text-white ${bump ? "anim-bump" : ""}`}>{queued}</span>
                  )}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>
      {config.accounts && <PolicyNotice />}
      {path === "/workspace" && <InstallBar />}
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
