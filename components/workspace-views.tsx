"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FoundStep, GapQuestions, LogoTile, SourcesStep, emptyProfile, fmtDate, gapsFor } from "@/components/onboarding";
import { PartnerNote, Thinking, usePartner } from "@/components/partner";
import { ReadinessPath } from "@/components/readiness";
import { Loading, PageHeader } from "@/components/ui";
import { BUCKETS, buildBriefing, buildInsights, buildPath, formatGBP, regionOf, routeName, STATUS_LABEL, STAGE_SHORT } from "@/lib/briefing";
import { buildReadiness, nextBestStep } from "@/lib/readiness";
import { coverage } from "@/lib/proof";
import { useWorkspace } from "@/lib/store";
import { useProof } from "@/lib/use-proof";
import type { Briefing, CompanyProfile, Intake, PitchFacts, RouteStep, Workspace } from "@/lib/types";

/**
 * The workspace is a set of separate tools around one company profile, not a numbered
 * journey. Home shows each tool and what it has made so far; Plan, Profile and the tools
 * each have their own page. Setting up (website, found, gap questions) runs wherever the
 * founder starts it, and lands back on the page they came from.
 */

async function aiPlan(intake: Intake, profile: CompanyProfile | null): Promise<Briefing | null> {
  try {
    const r = await fetch("/api/ai/briefing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ intake, profile }) });
    if (!r.ok) return null;
    const data = (await r.json()) as { briefing?: Briefing };
    return data.briefing ?? null;
  } catch {
    return null;
  }
}

const PLAN_LINES = [
  "Looking at how you're set up…",
  "Working out what you can go for today…",
  "Checking which tax reliefs and schemes apply to you…",
  "Putting it in the right order…",
];

const EMPTY_FACTS: PitchFacts = { problem: "", solution: "", traction: "", team: "", market: "", model: "", competition: "", whyNow: "", milestone: "", notes: "" };

/** The confirmed profile fills the plan answers and the pitch questions, so nothing is asked twice. */
function applyProfile(w: Workspace, p: CompanyProfile, founderName: string): Workspace {
  const i = w.intake;
  const registered = !!p.company.number && p.company.active !== false;
  const oneLiner = [p.oneLiner.trim(), p.customer.trim() && !p.oneLiner.toLowerCase().includes(p.customer.toLowerCase().slice(0, 12)) ? `For ${p.customer.trim().replace(/\.$/, "")}.` : ""]
    .filter(Boolean)
    .join(" ");
  const facts = { ...EMPTY_FACTS, ...w.pitchFacts };
  const fill = (k: keyof PitchFacts, v: string) => (facts[k].trim() ? facts[k] : v.trim());
  return {
    ...w,
    profile: p,
    intake: {
      ...i,
      founderName: founderName || i.founderName,
      companyName: p.name.trim() || i.companyName,
      building: oneLiner || i.building,
      stage: p.stageGuess || i.stage,
      status: registered ? "uk_ltd" : i.status,
      location: p.location.trim() || i.location,
    },
    pitchFacts: {
      ...facts,
      problem: fill("problem", p.problem),
      solution: fill("solution", p.description),
      traction: fill("traction", p.traction),
      team: fill("team", p.team),
      market: fill("market", p.customer),
    },
  };
}

/** "A registered Ltd company" -> "a registered Ltd company": lower the first letter only, so names keep their capitals. */
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

type Mode = "sources" | "found" | "gaps" | "view";
export type WorkspaceView = "home" | "plan" | "profile";

export function WorkspaceHub({ view }: { view: WorkspaceView }) {
  const { ws, update, ready, config } = useWorkspace();
  const { celebrate } = usePartner();
  const [mode, setMode] = useState<Mode | null>(null);
  const [found, setFound] = useState<CompanyProfile | null>(null);
  const [askAll, setAskAll] = useState(false);
  const [building, setBuilding] = useState(false);

  if (!ready) return <Loading />;
  const current: Mode = mode ?? (ws.briefing ? "view" : ws.profile?.confirmedAt ? "gaps" : "sources");
  const backToView = ws.briefing ? () => setMode("view") : undefined;

  if (building)
    return (
      <div className="card mx-auto max-w-2xl">
        <Thinking lines={PLAN_LINES} interval={650} />
      </div>
    );

  const makePlan = async (intake: Intake) => {
    const first = !ws.briefing;
    setBuilding(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    const minWait = new Promise((r) => setTimeout(r, PLAN_LINES.length * 650 + 300));
    // Claude writes the plan when it's switched on; the built-in rules are the backup.
    let briefing: Briefing | null = null;
    if (config.ai) briefing = await aiPlan(intake, ws.profile ?? null);
    await minWait;
    // New answers mean a new profile: clear old matches so Who fits re-scouts against it.
    update((w) => ({ ...w, intake, briefing: briefing ?? buildBriefing(intake), slides: null, grantAnswers: null, targets: [], scoutedAt: null, scoutSource: null }));
    setMode("view");
    setAskAll(false);
    setBuilding(false);
    celebrate(
      first ? "You're set up. Your plan, funders, pitch pack and outreach all work from this profile now." : "Updated. Your plan, matches and pitch now use your new answers.",
      null,
      true,
    );
  };

  if (current === "sources")
    return (
      <SourcesStep
        initial={ws.profile ?? null}
        onFound={(p) => {
          setFound(p);
          setMode("found");
          window.scrollTo({ top: 0 });
        }}
        onSkip={() => {
          update((w) => ({ ...w, profile: { ...emptyProfile(), ...w.profile, confirmedAt: new Date().toISOString() } }));
          setAskAll(true);
          setMode("gaps");
        }}
        onCancel={backToView}
      />
    );

  if (current === "found" && found)
    return (
      <FoundStep
        profile={found}
        founderName={ws.intake.founderName}
        onBack={() => setMode("sources")}
        onConfirm={(p, name) => {
          update((w) => applyProfile(w, p, name));
          setMode("gaps");
          window.scrollTo({ top: 0 });
        }}
      />
    );

  if (current === "gaps" || current === "found") {
    const gaps = gapsFor(ws.intake, ws.profile, askAll || !ws.profile?.foundAt);
    return (
      <GapQuestions
        key={gaps.join()}
        initial={ws.intake}
        gaps={gaps}
        foundSomething={!askAll && !!ws.profile?.foundAt}
        onBack={() => (ws.briefing && askAll ? setMode("view") : setMode("sources"))}
        onDone={(i) => void makePlan(i)}
      />
    );
  }

  const editProfile = () => setMode("sources");
  const editAnswers = () => {
    setAskAll(true);
    setMode("gaps");
  };
  if (view === "plan") return <PlanView onEditAnswers={editAnswers} />;
  if (view === "profile") return <ProfileView onEditProfile={editProfile} onEditAnswers={editAnswers} />;
  return <HomeView />;
}

function Summary() {
  const { ws } = useWorkspace();
  const i = ws.intake;
  return (
    <span className="text-ink-400">
      {[STAGE_SHORT[i.stage], STATUS_LABEL[i.status], i.location || "Location not set", i.ask ? `Looking for ${formatGBP(i.ask)}` : ""].filter(Boolean).join(" · ")}
    </span>
  );
}

/** The company strip: what every tool is built from. */
function CompanyStrip({ className = "" }: { className?: string }) {
  const { ws } = useWorkspace();
  const p = ws.profile;
  const i = ws.intake;
  return (
    <div className={`card flex flex-wrap items-center gap-4 p-4 sm:p-5 ${className}`}>
      <LogoTile url={p?.logoUrl} name={p?.name || i.companyName} color={p?.colors[0]} size={44} />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium text-ink">{p?.oneLiner || i.building}</p>
        <p className="text-xs text-ink-400">
          {p?.foundAt ? "From your website" + (p.company.number ? " and Companies House" : "") + ", checked by you." : "From your answers."} Every tool here uses this.
        </p>
      </div>
      <Link href="/workspace/profile" className="btn-link">Your profile</Link>
    </div>
  );
}

/* ---------- Home: one card per tool, each with its own result ---------- */

function Meter({ value, of }: { value: number; of: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-100" aria-hidden>
      <div className="h-full rounded-full bg-mint transition-all duration-700" style={{ width: `${of ? Math.round((value / of) * 100) : 0}%` }} />
    </div>
  );
}

function Made({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={`flex items-center gap-2 text-sm ${ok ? "text-ink" : "text-ink-400"}`}>
      <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-full ${ok ? "bg-mint text-white" : "border border-ink-200"}`} aria-hidden>
        {ok && (
          <svg viewBox="0 0 20 20" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
        )}
      </span>
      {children}
      <span className="sr-only">{ok ? "(ready)" : "(not yet)"}</span>
    </li>
  );
}

function ToolCard({ title, gives, href, cta, children, className = "" }: { title: string; gives: string; href: string; cta: string; children: ReactNode; className?: string }) {
  return (
    <section className={`card flex flex-col p-5 sm:p-6 ${className}`}>
      <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-400">{gives}</p>
      <div className="mt-5 flex-1">{children}</div>
      <Link href={href} className="btn-ghost mt-6 self-start">{cta} →</Link>
    </section>
  );
}

function Stat({ n, label }: { n: number | string; label: string }) {
  return (
    <div>
      <p className="font-display text-2xl font-semibold tracking-tight">{n}</p>
      <p className="text-xs text-ink-400">{label}</p>
    </div>
  );
}

function WhyYouCard() {
  const { items, answer, loading } = useProof();
  const checks = coverage(items);
  return (
    <ToolCard title="Why you" gives="Your answer to the question every investor is thinking: why should I back you?" href="/workspace/why-you" cta={answer ? "Open my answer" : "Build my answer"}>
      {answer && !answer.stale ? (
        <p className="border-l-2 border-mint pl-3 text-[15px] font-medium leading-relaxed text-ink">{answer.headline}</p>
      ) : (
        <p className="text-sm text-ink-600">{loading ? "Looking…" : items.length ? `${items.length} ${items.length === 1 ? "piece" : "pieces"} of proof saved, covering ${checks.filter((c) => c.ok).length} of the ${checks.length} things I look for.` : "Nothing here yet. Start with one hard thing you finished."}</p>
      )}
    </ToolCard>
  );
}

function HomeView() {
  const { ws } = useWorkspace();
  const b = ws.briefing!;
  const i = ws.intake;
  const region = regionOf(i);
  const path = b.path?.length ? b.path : buildPath(i, b.primary, b.secondary);
  const steps = buildReadiness(ws).filter((s) => s.when === "now");
  const inPlace = steps.filter((s) => s.done).length;
  const next = nextBestStep(buildReadiness(ws));

  const drafts = ws.outreach.filter((o) => o.status === "Draft" || o.status === "Queued").length;
  const sent = ws.outreach.filter((o) => o.status === "Sent / Applied").length;
  const replies = ws.outreach.filter((o) => o.status === "Reply / Meeting" || !!o.reply).length;
  const deck = !!ws.slides?.length;
  const summary = !!ws.summary;
  const grant = !!ws.grantAnswers?.length;
  const funders = ws.targets.length;
  const apps = ws.applications ?? [];

  return (
    <div>
      <PageHeader eyebrow="Home" title={i.companyName || "Your workspace"}>
        <Summary />
      </PageHeader>

      <CompanyStrip className="mb-6" />

      {next && (
        <PartnerNote className="mb-8 max-w-2xl">
          Your next best move: <strong className="font-semibold">{lowerFirst(next.label)}</strong>. It takes {lowerFirst(next.time)}.{" "}
          <Link href="/workspace/plan" className="underline underline-offset-2">Open your plan</Link>
        </PartnerNote>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <ToolCard title="Funding plan" gives="Your route to money, and the things backers check, with help on each." href="/workspace/plan" cta="Open plan">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-mint-700">Start with</p>
          <p className="mt-0.5 font-medium text-ink">{path[0]?.title || routeName(b.primary, region)}</p>
          <div className="mt-4 flex items-baseline justify-between gap-3 text-sm">
            <span className="text-ink-600">Things backers check</span>
            <span className="font-medium text-ink">{inPlace} of {steps.length} in place</span>
          </div>
          <div className="mt-2"><Meter value={inPlace} of={steps.length} /></div>
        </ToolCard>

        <ToolCard
          title="Who fits"
          gives="Named angels, funds and grants that fit what you're building, with why each one fits."
          href="/workspace/scout"
          cta={funders ? "See funders" : "Find funders"}
        >
          {funders ? (
            <div className="flex gap-8">
              <Stat n={funders} label="found for you" />
              <Stat n={ws.outreach.length} label="on your shortlist" />
            </div>
          ) : (
            <p className="text-sm text-ink-600">Not searched yet. It takes about a minute and uses your profile.</p>
          )}
          {ws.scoutedAt && <p className="mt-3 text-xs text-ink-400">Last searched {new Date(ws.scoutedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>}
        </ToolCard>

        <WhyYouCard />

        <ToolCard title="Pitch pack" gives="The documents backers ask for, written from your profile and ready to download." href="/workspace/pitch" cta={deck || summary || grant ? "Open pitch pack" : "Make my pitch pack"}>
          <ul className="space-y-2">
            <Made ok={deck}>Pitch deck</Made>
            <Made ok={summary}>One-page summary</Made>
            <Made ok={grant}>Grant application answers</Made>
          </ul>
        </ToolCard>

        <ToolCard
          title="Apply with me"
          gives="Pick a grant and I'll draft every answer on its form, list what to have ready, and write your pitch video script."
          href="/workspace/apply"
          cta={apps.length ? "Open applications" : "Start an application"}
        >
          {apps.length ? (
            <div className="flex gap-8">
              <Stat n={apps.filter((a) => a.status !== "submitted").length} label="in progress" />
              <Stat n={apps.filter((a) => a.status === "submitted").length} label="submitted" />
            </div>
          ) : (
            <p className="text-sm text-ink-600">No applications yet. Start from any grant on Who fits, or type one in.</p>
          )}
        </ToolCard>

        <ToolCard title="Outreach" gives="Your emails and applications to each funder, and what came back." href="/workspace/outreach" cta="Open outreach">
          {ws.outreach.length ? (
            <div className="flex gap-8">
              <Stat n={drafts} label="to send" />
              <Stat n={sent} label="sent" />
              <Stat n={replies} label={replies === 1 ? "reply" : "replies"} />
            </div>
          ) : (
            <p className="text-sm text-ink-600">Nothing here yet. Add funders from Who fits and I&apos;ll draft each message.</p>
          )}
        </ToolCard>
      </div>
    </div>
  );
}

/* ---------- Plan: the route and the readiness path ---------- */

const WHEN_LABEL: Record<RouteStep["when"], string> = { now: "Now", next: "Next", later: "Then" };

function PlanView({ onEditAnswers }: { onEditAnswers: () => void }) {
  const { ws } = useWorkspace();
  const b = ws.briefing!;
  const i = ws.intake;
  const region = regionOf(i);
  // Plans written before the route and insights existed get them from the rules.
  const path = b.path?.length ? b.path : buildPath(i, b.primary, b.secondary);
  const insights = b.insights?.length ? b.insights : buildInsights(i);
  const next = nextBestStep(buildReadiness(ws));

  const take = next
    ? `Start with ${routeName(b.primary, region).toLowerCase().replace("seis", "SEIS")}. Your next best move is "${lowerFirst(next.label)}", and it takes ${lowerFirst(next.time)}.`
    : "You've got everything backers usually check for this stage. Go to Who fits and start with the top three.";

  return (
    <div>
      <PageHeader
        eyebrow="Funding plan"
        title={i.companyName ? `${i.companyName}: here's your route.` : "Here's your route."}
        actions={
          <>
            <button className="btn-ghost" onClick={onEditAnswers}>Change answers</button>
            <Link href="/workspace/scout" className="btn-primary">See who fits →</Link>
          </>
        }
      >
        <Summary />
      </PageHeader>

      <PartnerNote className="mb-8 max-w-2xl">{take}</PartnerNote>

      {/* The route, in order */}
      <section className="card anim-rise overflow-hidden">
        <div className="bg-ink px-6 py-7 text-white sm:px-8">
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-mint">
            The route I recommend
            {b.source === "ai" && <span className="chip bg-white/10 text-ink-200">Written with Claude</span>}
          </p>
          <h2 className="mt-2 max-w-3xl font-display text-2xl font-semibold tracking-tight sm:text-[30px] sm:leading-tight">{b.headline}</h2>
          <ol className="mt-7 grid gap-3 md:grid-cols-3">
            {path.map((s, k) => (
              <li key={k} className={`relative rounded-2xl p-4 ${k === 0 ? "bg-white text-ink" : "bg-white/[0.06] text-white"}`}>
                <p className={`text-[12px] font-semibold uppercase tracking-[0.08em] ${k === 0 ? "text-mint-700" : "text-mint"}`}>{WHEN_LABEL[s.when]}</p>
                <p className="mt-1 font-display text-lg font-semibold tracking-tight">{s.title}</p>
                <p className={`mt-1.5 text-sm leading-relaxed ${k === 0 ? "text-ink-600" : "text-ink-300"}`}>{s.detail}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="grid gap-8 px-6 py-7 sm:px-8 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">Why {routeName(b.primary, region).replace(/ \(SEIS\)/, "").toLowerCase()} first</h3>
            <ul className="stagger mt-3 space-y-3">
              {b.why.map((w, k) => (
                <li key={k} className="flex gap-3 text-[15px] leading-relaxed" style={{ ["--i" as string]: k + 3 }}>
                  <svg viewBox="0 0 20 20" className="mt-1 h-4 w-4 shrink-0 text-mint" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                  {w}
                </li>
              ))}
            </ul>
            <div className="mt-5 rounded-xl bg-paper px-4 py-3.5 text-sm leading-relaxed text-ink-600">
              <strong className="font-semibold text-ink">Not yet:</strong> {b.notYet}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Things you might not know</h3>
            <ul className="mt-3 space-y-3">
              {insights.map((n, k) => (
                <li key={k} className="rounded-xl border border-mint/30 bg-mint-50/50 px-4 py-3">
                  <p className="text-[15px] font-medium text-ink">{n.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-600">{n.body}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-400">{BUCKETS[b.primary].plainName}. Practical guidance, not regulated financial or tax advice.</p>
          </div>
        </div>
      </section>

      <ReadinessPath />
    </div>
  );
}

/* ---------- Profile: the one record every tool reads ---------- */

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-ink-100 py-3 sm:grid sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt className="text-sm text-ink-400">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line text-[15px] leading-relaxed text-ink sm:mt-0">{children || <span className="text-ink-300">Not added</span>}</dd>
    </div>
  );
}

function ProfileView({ onEditProfile, onEditAnswers }: { onEditProfile: () => void; onEditAnswers: () => void }) {
  const { ws } = useWorkspace();
  const p = ws.profile;
  const i = ws.intake;
  const c = p?.company;
  const link = (u?: string) =>
    u ? (
      <a href={u.startsWith("http") ? u : `https://${u}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">{u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>
    ) : null;

  return (
    <div>
      <PageHeader
        eyebrow="Profile"
        title={p?.name || i.companyName || "Your company"}
        actions={
          <>
            <button className="btn-ghost" onClick={onEditAnswers}>Change answers</button>
            <button className="btn-primary" onClick={onEditProfile}>{p?.foundAt ? "Update from website" : "Add your website"}</button>
          </>
        }
      >
        <span className="text-ink-400">Your plan, Who fits, Pitch pack and Outreach all read from this. Change it here and they follow.</span>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section className="card p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-4">
            <LogoTile url={p?.logoUrl} name={p?.name || i.companyName} color={p?.colors[0]} size={56} />
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold tracking-tight">{p?.name || i.companyName || "Your company"}</p>
              {p?.colors.length ? (
                <div className="mt-1 flex gap-1">
                  {p.colors.map((col) => (
                    <span key={col} className="h-4 w-4 rounded border border-ink-100" style={{ background: col }} title={col} />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <dl>
            <Fact label="What you do">{p?.oneLiner || i.building}</Fact>
            <Fact label="Who pays">{p?.customer}</Fact>
            <Fact label="The problem">{p?.problem}</Fact>
            <Fact label="Proof so far">{p?.traction || ws.pitchFacts?.traction}</Fact>
            <Fact label="Team">{p?.team || ws.pitchFacts?.team}</Fact>
            <Fact label="What the money is for">{i.spend}</Fact>
            <Fact label="Website">{link(p?.website)}</Fact>
            <Fact label="LinkedIn">{link(p?.linkedin)}</Fact>
          </dl>
        </section>

        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="text-sm font-semibold text-ink">Where you are</h2>
            <dl className="mt-2 text-sm">
              {[
                ["Stage", STAGE_SHORT[i.stage]],
                ["Set up as", STATUS_LABEL[i.status]],
                ["Based in", i.location],
                ["Looking for", i.ask ? formatGBP(i.ask) : ""],
                ["Would move for funding", !i.moveTo ? "" : i.moveTo === "no" ? "No" : i.moveTo === "anywhere" ? "Yes, anywhere" : `Yes: ${i.moveTo}`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-t border-ink-100 py-2 first:border-0">
                  <dt className="text-ink-400">{k}</dt>
                  <dd className="text-right text-ink">{v || "Not set"}</dd>
                </div>
              ))}
            </dl>
          </section>
          {c?.number ? (
            <section className="card p-5">
              <h2 className="text-sm font-semibold text-ink">Companies House</h2>
              <dl className="mt-2 text-sm">
                {[
                  ["Name", c.legalName],
                  ["Number", c.number],
                  ["Registered", c.incorporatedOn ? fmtDate(c.incorporatedOn) : ""],
                  ["Status", c.active === false ? "Not active" : "Active"],
                  ["Directors", c.officers?.join(", ")],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 border-t border-ink-100 py-2 first:border-0">
                    <dt className="text-ink-400">{k}</dt>
                    <dd className="text-right text-ink">{v || "Not listed"}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          {p?.confirmedAt && <p className="px-1 text-xs text-ink-400">Last checked by you {new Date(p.confirmedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.</p>}
        </aside>
      </div>
    </div>
  );
}
