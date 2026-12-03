import Link from "next/link";
import { Logo, TAGLINE } from "@/components/Logo";

const STEPS = [
  {
    n: "1",
    title: "Ground Your Feet",
    body: "Answer 4 plain questions. Get a no-jargon briefing on which funding fits you right now (angels, grants, micro-VC or revenue-first) and why, plus a clear list of what you have vs. what you're missing.",
  },
  {
    n: "2",
    title: "Scout the 2–5 right people",
    body: "FundPatnr scans active angels (including first-time angels writing £25k–£100k cheques), pre-seed funds and grant schemes, then ranks them by real fit with your stage, sector and timing.",
  },
  {
    n: "3",
    title: "Build your pitch & grant pack",
    body: "Proven cold emails, LinkedIn openers, a 1-page investor memo, a 10-slide deck and grant answers, pre-filled with your details and ready to edit and export.",
  },
  {
    n: "4",
    title: "Run outreach on autopilot",
    body: "One queue for every investor email and grant application. Review each one or switch to Auto-Pilot, then launch and track Draft → Sent → Reply.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <Link href="/workspace" className="btn-primary !py-2">Open my workspace</Link>
      </header>

      <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 md:pt-20">
        <div className="max-w-3xl">
          <p className="label text-mint-600">For founders who don't speak VC</p>
          <h1 className="mt-4 font-serif text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl">
            Find the few backers who'll actually say yes.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-600">{TAGLINE}.</p>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-400">
            No jargon, no 300-name spreadsheets. FundPatnr tells you which kind of money fits you today, finds the 2–5 right-fit investors, first-time angels or grants, builds your pitch and grant pack from proven templates, and runs the outreach for you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/workspace" className="btn-accent !px-6 !py-3 text-base">Start free: 4 questions</Link>
            <a href="#how" className="btn-ghost !px-6 !py-3 text-base">How it works</a>
          </div>
          <p className="mt-4 text-xs text-ink-400">Free: your full briefing and top 3 matches. No card needed.</p>
        </div>
      </section>

      <section id="how" className="border-y border-ink-100 bg-white">
        <div className="mx-auto grid max-w-6xl gap-px overflow-hidden px-4 py-16 sm:px-6 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <div key={s.n} className="p-5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-sm font-bold text-white">{s.n}</span>
              <h3 className="mt-4 font-serif text-xl font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card p-7">
            <p className="label">Free</p>
            <p className="mt-2 font-serif text-3xl font-semibold">£0</p>
            <ul className="mt-5 space-y-2.5 text-[15px] text-ink-600">
              <li>✓ Ground Your Feet briefing</li>
              <li>✓ What you have vs. what you're missing</li>
              <li>✓ Your top 3 scouted matches</li>
              <li>✓ 3 template copies or exports</li>
            </ul>
          </div>
          <div className="card border-ink bg-ink p-7 text-white">
            <p className="label text-mint">Pro</p>
            <p className="mt-2 font-serif text-3xl font-semibold">Everything, unlocked</p>
            <ul className="mt-5 space-y-2.5 text-[15px] text-ink-200">
              <li>✓ Full investor, angel and grant list</li>
              <li>✓ Unlimited templates, pitch pack and grant PDF exports</li>
              <li>✓ Automated outreach and auto-apply dispatch</li>
              <li>✓ Review Before Send or Auto-Pilot, with status tracking</li>
            </ul>
            <Link href="/workspace" className="btn-accent mt-6">Start free, upgrade anytime</Link>
          </div>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs text-ink-400 sm:px-6">
        © {new Date().getFullYear()} FundPatnr. Practical guidance, not regulated financial or tax advice.
      </footer>
    </div>
  );
}
