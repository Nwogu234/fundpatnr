"use client";

import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from "react";

/** Fires once when the element scrolls into view. */
export function useInView<T extends Element>(opts: { threshold?: number; rootMargin?: string } = {}) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: opts.threshold ?? 0.18, rootMargin: opts.rootMargin ?? "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView, opts.threshold, opts.rootMargin]);
  return { ref, inView };
}

/** Fades and lifts content in as it scrolls into view. `group` staggers direct children instead. */
export function Reveal({
  children,
  as: Tag = "div",
  className = "",
  delay = 0,
  group = false,
  style,
  id,
}: {
  children: ReactNode;
  as?: ElementType;
  className?: string;
  delay?: number;
  group?: boolean;
  style?: CSSProperties;
  id?: string;
}) {
  const { ref, inView } = useInView<HTMLElement>();
  return (
    <Tag
      ref={ref}
      id={id}
      className={`${group ? "reveal-group" : "reveal"} ${inView ? "is-in" : ""} ${className}`}
      style={{ ...style, ["--d" as string]: `${delay}ms` }}
    >
      {children}
    </Tag>
  );
}

/** Counts up to `to` once visible (or immediately if `start` is true). */
export function CountUp({ to, duration = 1100, start, delay = 0, suffix = "", className = "" }: { to: number; duration?: number; start?: boolean; delay?: number; suffix?: string; className?: string }) {
  const { ref, inView } = useInView<HTMLSpanElement>({ threshold: 0.4 });
  const go = start ?? inView;
  const [n, setN] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (!go) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setN(to);
      from.current = to;
      return;
    }
    const startVal = from.current;
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - t0) / duration));
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(startVal + (to - startVal) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = to;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [go, to, duration, delay]);
  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {n}
      {suffix}
    </span>
  );
}

/** Types a line out, character by character. */
export function Typewriter({ text, speed = 26, start = true, className = "" }: { text: string; speed?: number; start?: boolean; className?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!start) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(text.length);
      return;
    }
    setShown(0);
    const id = setInterval(() => setShown((s) => (s >= text.length ? (clearInterval(id), s) : s + 1)), speed);
    return () => clearInterval(id);
  }, [text, speed, start]);
  return (
    <span className={className}>
      <span aria-hidden>
        {text.slice(0, shown)}
        {shown < text.length && <span className="caret" />}
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
