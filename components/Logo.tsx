import Link from "next/link";

export function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-2" aria-label="FundPatnr home">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-mint text-white">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 19V9l7-5 7 5v10" />
          <path d="M9 19v-5h6v5" />
        </svg>
      </span>
      <span className={`font-serif text-xl font-semibold tracking-tight ${light ? "text-white" : "text-ink"}`}>
        Fund<span className="text-mint">Patnr</span>
      </span>
    </Link>
  );
}

export const TAGLINE = "Your AI funding partner—from grounding your feet to getting in front of the right backers";
