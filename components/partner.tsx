"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/* ------------------------------------------------------------------
   The partner: FundPatnr's one consistent character.
   - Looks like the logo mark (ink tile, emerald rising line, dot).
   - Speaks in first person, briefly, like a candid founder friend.
   - Moves the same way everywhere: things rise and settle.
------------------------------------------------------------------- */

type MarkState = "idle" | "thinking" | "cheer" | "live";

export function PartnerMark({ size = 28, state = "idle", className = "" }: { size?: number; state?: MarkState; className?: string }) {
  return (
    <svg viewBox="0 0 28 28" width={size} height={size} className={`shrink-0 ${state !== "idle" ? `mark-${state}` : ""} ${className}`} aria-hidden>
      <rect width="28" height="28" rx="8" fill="#0F172A" />
      <path className="mark-line" d="M8 19.5 12.5 14l3 3L20 9.5" fill="none" stroke="#10B981" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="mark-dot" cx="20" cy="9.5" r="2" fill="#10B981" />
    </svg>
  );
}

/** A one-line aside from the partner. Used on every screen, always in the same voice. */
export function PartnerNote({ children, className = "", tone = "light", animate = true }: { children: ReactNode; className?: string; tone?: "light" | "dark"; animate?: boolean }) {
  const dark = tone === "dark";
  return (
    <div className={`flex items-start gap-3 ${animate ? "anim-rise-sm" : ""} ${className}`}>
      <PartnerMark size={30} />
      <div
        className={`relative rounded-2xl rounded-tl-md px-4 py-3 text-[14.5px] leading-relaxed ${
          dark ? "bg-white/10 text-white/90" : "border border-ink-100 bg-white text-ink-600 shadow-card"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/** Loading state with character: the mark draws its line while the partner says what it's doing. */
export function Thinking({ lines, interval = 900, className = "", compact = false }: { lines: string[]; interval?: number; className?: string; compact?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (lines.length < 2) return;
    const id = setInterval(() => setI((n) => Math.min(n + 1, lines.length - 1)), interval);
    return () => clearInterval(id);
  }, [lines.length, interval]);
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? "py-10" : "py-24"} ${className}`} role="status" aria-live="polite">
      <div className="relative">
        <span className="absolute inset-0 rounded-[10px] bg-mint/30" style={{ animation: "halo 1.6s var(--ease-climb) infinite" }} />
        <PartnerMark size={compact ? 40 : 52} state="thinking" className="relative" />
      </div>
      <p key={i} className="anim-rise-sm mt-6 max-w-sm font-display text-lg font-medium tracking-tight text-ink">{lines[i]}</p>
      {lines.length > 1 && (
        <div className="mt-4 flex gap-1.5" aria-hidden>
          {lines.map((_, k) => (
            <span key={k} className={`h-1 rounded-full transition-all duration-500 ${k <= i ? "w-5 bg-mint" : "w-1.5 bg-ink-100"}`} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Toasts and celebrations ---------------- */

interface Toast {
  id: number;
  text: ReactNode;
  kind: "say" | "win";
  leaving?: boolean;
}

interface Burst {
  id: number;
  x: number;
  y: number;
  big: boolean;
}

interface PartnerCtx {
  /** A quiet confirmation in the partner's voice. */
  say: (text: ReactNode) => void;
  /** A milestone. Toast plus a small burst of sparks from `from` (an element) or the toast. */
  celebrate: (text: ReactNode, from?: Element | null, big?: boolean) => void;
}

const Ctx = createContext<PartnerCtx>({ say: () => {}, celebrate: () => {} });
export const usePartner = () => useContext(Ctx);

export function PartnerProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const nextId = useRef(1);

  const push = useCallback((text: ReactNode, kind: Toast["kind"]) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    const ttl = kind === "win" ? 4200 : 3000;
    setTimeout(() => setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x))), ttl);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ttl + 260);
  }, []);

  const say = useCallback((text: ReactNode) => push(text, "say"), [push]);

  const celebrate = useCallback(
    (text: ReactNode, from?: Element | null, big = false) => {
      push(text, "win");
      const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (reduce) return;
      let x = window.innerWidth / 2;
      let y = window.innerHeight - 70;
      if (from) {
        const r = from.getBoundingClientRect();
        x = r.left + r.width / 2;
        y = r.top + r.height / 2;
      }
      const id = nextId.current++;
      setBursts((b) => [...b, { id, x, y, big }]);
      setTimeout(() => setBursts((b) => b.filter((z) => z.id !== id)), 1100);
    },
    [push],
  );

  return (
    <Ctx.Provider value={{ say, celebrate }}>
      {children}
      <div className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 px-4 pb-[max(20px,env(safe-area-inset-bottom))]" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink py-2.5 pl-2.5 pr-4 text-[14px] text-white shadow-lift"
            style={{ animation: t.leaving ? "toast-out 240ms ease-in forwards" : "toast-in 380ms var(--ease-climb) both" }}
          >
            <PartnerMark size={28} state={t.kind === "win" ? "cheer" : "idle"} className="rounded-lg ring-1 ring-white/10" />
            <span className="leading-snug">{t.text}</span>
          </div>
        ))}
      </div>
      {bursts.map((b) => (
        <Sparks key={b.id} x={b.x} y={b.y} big={b.big} />
      ))}
    </Ctx.Provider>
  );
}

function Sparks({ x, y, big }: { x: number; y: number; big: boolean }) {
  const [parts] = useState(() => {
    const n = big ? 22 : 12;
    return Array.from({ length: n }, (_, k) => {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.5;
      const dist = (big ? 90 : 52) + Math.random() * (big ? 70 : 30);
      return {
        dx: Math.cos(a) * dist,
        dy: Math.sin(a) * dist - (big ? 30 : 14),
        size: 4 + Math.random() * (big ? 5 : 3),
        color: k % 4 === 0 ? "#0F172A" : k % 3 === 0 ? "#A7F3D0" : "#10B981",
        round: k % 2 === 0,
        delay: Math.random() * 60,
      };
    });
  });
  return (
    <div className="pointer-events-none fixed z-[70]" style={{ left: x, top: y }} aria-hidden>
      {parts.map((p, k) => (
        <span
          key={k}
          className="absolute block"
          style={{
            width: p.size,
            height: p.round ? p.size : p.size * 0.45,
            borderRadius: p.round ? 999 : 2,
            background: p.color,
            ["--dx" as string]: `${p.dx}px`,
            ["--dy" as string]: `${p.dy}px`,
            animation: `spark 900ms var(--ease-climb) ${p.delay}ms both`,
          }}
        />
      ))}
    </div>
  );
}
