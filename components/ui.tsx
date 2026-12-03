"use client";

import { useState, type ReactNode } from "react";
import { PartnerMark, PartnerNote, Thinking } from "@/components/partner";

export function CopyButton({ text, label = "Copy", onBeforeCopy, className = "btn-ghost" }: { text: string; label?: string; onBeforeCopy?: () => boolean; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`${className} !px-3 !py-1.5 text-xs`}
      onClick={async () => {
        if (onBeforeCopy && !onBeforeCopy()) return;
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 1600);
      }}
    >
      {done ? (
        <span className="anim-pop inline-flex items-center gap-1 text-mint-700">
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
          Copied
        </span>
      ) : (
        label
      )}
    </button>
  );
}

export function PageHeader({ eyebrow, title, children, actions, note }: { eyebrow: string; title: string; children?: ReactNode; actions?: ReactNode; note?: ReactNode }) {
  return (
    <div className="mb-10">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="anim-rise-sm text-[13px] font-medium text-mint-700">{eyebrow}</p>
          <h1 className="anim-rise mt-2 font-display text-[32px] font-semibold leading-[1.08] tracking-tighter2 text-ink md:text-[44px]" style={{ animationDelay: "60ms" }}>{title}</h1>
          {children && <div className="anim-rise mt-4 text-[16px] leading-relaxed text-ink-600" style={{ animationDelay: "120ms" }}>{children}</div>}
        </div>
        {actions && <div className="anim-rise flex flex-wrap gap-2" style={{ animationDelay: "160ms" }}>{actions}</div>}
      </div>
      {note && (
        <div className="mt-6 max-w-2xl" style={{ animationDelay: "240ms" }}>
          <PartnerNote>{note}</PartnerNote>
        </div>
      )}
    </div>
  );
}

/** An empty screen is a conversation, not a dead end: the partner says what's missing and how to fix it. */
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="card anim-rise relative flex flex-col items-center overflow-hidden px-6 py-20 text-center">
      <svg viewBox="0 0 600 160" className="pointer-events-none absolute inset-x-0 bottom-0 h-40 w-full text-mint/15" preserveAspectRatio="none" aria-hidden>
        <path d="M0 150 C 150 140, 220 110, 300 90 S 480 40, 600 10" fill="none" stroke="currentColor" strokeWidth="2" className="draw-in" style={{ ["--len" as string]: 700 }} />
      </svg>
      <div className="anim-float"><PartnerMark size={48} state="live" /></div>
      <h3 className="mt-6 font-display text-2xl font-semibold tracking-tight">{title}</h3>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-600">{body}</p>
      {action && <div className="relative mt-7">{action}</div>}
    </div>
  );
}

const LOADING_LINES = ["Opening your workspace…", "Finding where we left off…"];

export function Loading({ lines = LOADING_LINES }: { lines?: string[] }) {
  return <Thinking lines={lines} compact />;
}

export function ModeBadge({ live, liveLabel = "Live", demoLabel = "Demo data" }: { live: boolean; liveLabel?: string; demoLabel?: string }) {
  return (
    <span className={`chip ${live ? "bg-mint-50 text-mint-700" : "bg-ink-50 text-ink-600"}`}>
      <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${live ? "bg-mint" : "bg-ink-300"}`} />
      {live ? liveLabel : demoLabel}
    </span>
  );
}

export function LockIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 1 1 8 0v4" />
    </svg>
  );
}
