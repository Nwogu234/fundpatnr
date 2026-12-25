"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PartnerMark } from "@/components/partner";
import { isIOS } from "@/lib/use-dictation";

/**
 * Putting FundPatnr on a phone's home screen. Android browsers offer a one-tap install;
 * iPhones only allow it from the Share menu, so there we show the taps.
 */

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// The browser fires this once, often before any page has mounted, so it's caught as soon as this file loads.
let waiting: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    waiting = e as InstallEvent;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    waiting = null;
    tell();
  });
}

type Way = "installed" | "button" | "ios" | "in-app" | "menu" | null;

function wayToInstall(): Way {
  if (window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) return "installed";
  if (waiting) return "button";
  // Browsers inside Facebook, Instagram, LinkedIn and Gmail can't install anything.
  if (/FBAN|FBAV|Instagram|LinkedInApp|GSA\/|; wv\)/.test(navigator.userAgent)) return "in-app";
  return isIOS() ? "ios" : /Android/.test(navigator.userAgent) ? "menu" : null;
}

function useInstall() {
  const [way, setWay] = useState<Way>(null);
  useEffect(() => {
    const read = () => setWay(wayToInstall());
    read();
    listeners.add(read);
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
    return () => void listeners.delete(read);
  }, []);
  const install = async () => {
    const e = waiting;
    if (!e) return;
    waiting = null; // the browser lets each one be used once
    await e.prompt();
    await e.userChoice.catch(() => null);
    tell();
  };
  return { way, install };
}

function Steps({ way }: { way: Way }) {
  if (way === "in-app") return <p>Open this page in {isIOS() ? "Safari" : "Chrome"} first: look for &ldquo;Open in browser&rdquo; in the menu. Then you can add it to your home screen.</p>;
  const steps = way === "ios" ? ["Tap the Share button. If you can't see it, tap the three dots first.", "Scroll down and tap Add to Home Screen.", "Tap Add."] : ["Tap your browser's menu (three dots or lines).", "Tap Install app or Add to Home screen."];
  return (
    <ol className="space-y-1.5">
      {steps.map((s, n) => (
        <li key={s} className="flex gap-2.5"><span className="font-medium text-mint-700">{n + 1}</span>{s}</li>
      ))}
    </ol>
  );
}

/** "Add FundPatnr to your home screen", shown on Talk until it's installed. */
export function InstallCard() {
  const { way, install } = useInstall();
  const [open, setOpen] = useState(false);
  if (!way || way === "installed") return null;
  return (
    <div className="card px-4 py-3 text-left text-[14px] leading-relaxed text-ink-600">
      <div className="flex items-center justify-between gap-3">
        <span>Add FundPatnr to your home screen.</span>
        <button type="button" className="btn-ghost shrink-0 !px-4 !py-2 text-[13px]" aria-expanded={way === "button" ? undefined : open} onClick={() => (way === "button" ? void install() : setOpen((o) => !o))}>
          {way === "button" ? "Install" : open ? "Close" : "Show me how"}
        </button>
      </div>
      {open && way !== "button" && <div ref={(el) => el?.scrollIntoView({ block: "end", behavior: "smooth" })} className="anim-rise-sm mt-3 border-t border-ink-100 pt-3"><Steps way={way} /></div>}
    </div>
  );
}

const HIDE_KEY = "fundpatnr.talkbar.hidden";

/** On a phone, Home points to Talk once, until it's dismissed. */
export function InstallBar() {
  const [show, setShow] = useState(false);
  useInstall(); // registers the offline page and catches the install offer early
  useEffect(() => {
    try { setShow(localStorage.getItem(HIDE_KEY) !== "1"); } catch { setShow(true); }
  }, []);
  if (!show) return null;
  const hide = () => {
    setShow(false);
    try { localStorage.setItem(HIDE_KEY, "1"); } catch { /* storage unavailable */ }
  };
  return (
    <div className="no-print anim-rise-sm mx-5 mt-4 flex items-center gap-3 rounded-2xl bg-ink py-3 pl-3 pr-2 text-white sm:hidden">
      <PartnerMark size={32} className="rounded-lg ring-1 ring-white/10" />
      <p className="flex-1 text-[14px] leading-snug">On your phone? Speak your changes and questions instead of typing them.</p>
      <Link href="/workspace/talk" className="rounded-full bg-white px-4 py-2.5 text-[13px] font-medium text-ink">Talk</Link>
      <button type="button" onClick={hide} aria-label="Hide this" className="grid h-10 w-8 place-items-center text-white/60">
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m5 5 10 10M15 5 5 15" /></svg>
      </button>
    </div>
  );
}
