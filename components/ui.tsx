"use client";

import { useState, type ReactNode } from "react";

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
      {done ? "Copied ✓" : label}
    </button>
  );
}

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <p className="label text-mint-600">{eyebrow}</p>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-ink md:text-4xl">{title}</h1>
        {children && <div className="mt-3 text-[15px] leading-relaxed text-ink-600">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <h3 className="font-serif text-xl font-semibold">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-ink-600">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ModeBadge({ live, liveLabel = "Live", demoLabel = "Demo data" }: { live: boolean; liveLabel?: string; demoLabel?: string }) {
  return (
    <span className={`chip ${live ? "bg-mint-50 text-mint-700" : "bg-amber-50 text-amber-700"}`}>
      <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${live ? "bg-mint" : "bg-amber-500"}`} />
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
