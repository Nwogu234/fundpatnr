import Link from "next/link";

export function Logo({ href = "/", light = false, compact = false }: { href?: string; light?: boolean; /** Just the mark on a phone, where the header has more to fit. */ compact?: boolean }) {
  return (
    <Link href={href} className="flex shrink-0 items-center gap-2" aria-label="FundPatnr home">
      <svg viewBox="0 0 28 28" className="h-7 w-7" aria-hidden>
        <rect width="28" height="28" rx="8" fill={light ? "#fff" : "#0F172A"} />
        <path d="M8 19.5 12.5 14l3 3L20 9.5" fill="none" stroke="#10B981" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="20" cy="9.5" r="2" fill="#10B981" />
      </svg>
      <span className={`${compact ? "hidden sm:inline" : ""} font-display text-[19px] font-semibold tracking-[-0.03em] ${light ? "text-white" : "text-ink"}`}>FundPatnr</span>
    </Link>
  );
}

export const TAGLINE = "Your AI funding partner—from grounding your feet to getting in front of the right backers";
