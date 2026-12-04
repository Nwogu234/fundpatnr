"use client";

import Link from "next/link";
import { useState } from "react";
import { FoundStep, GapQuestions, LogoTile, SourcesStep, emptyProfile, gapsFor } from "@/components/onboarding";
import { PartnerNote, Thinking, usePartner } from "@/components/partner";
import { ReadinessPath } from "@/components/readiness";
import { Loading, PageHeader } from "@/components/ui";
import { BUCKETS, buildBriefing, buildInsights, buildPath, formatGBP, regionOf, routeName, STATUS_LABEL, STAGE_SHORT } from "@/lib/briefing";
import { buildReadiness, nextBestStep } from "@/lib/readiness";
import { useWorkspace } from "@/lib/store";
import type { Briefing, CompanyProfile, Intake, PitchFacts, RouteStep, Workspace } from "@/lib/types";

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

type Mode = "sources" | "found" | "gaps" | "plan";

export default function YourPlanPage() {
  const { ws, update, ready, config } = useWorkspace();
  const { celebrate } = usePartner();
  const [mode, setMode] = useState<Mode | null>(null);
  const [found, setFound] = useState<CompanyProfile | null>(null);
  const [askAll, setAskAll] = useState(false);
  const [building, setBuilding] = useState(false);

  if (!ready) return <Loading />;
  const current: Mode = mode ?? (ws.briefing ? "plan" : ws.profile?.confirmedAt ? "gaps" : "sources");

  if (building)
    return (
      <div className="card mx-auto max-w-2xl">
        <Thinking lines={PLAN_LINES} interval={650} />
      </div>
    );

  const makePlan = async (intake: Intake) => {
    setBuilding(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    const minWait = new Promise((r) => setTimeout(r, PLAN_LINES.length * 650 + 300));
    // Claude writes the plan when it's switched on; the built-in rules are the backup.
    let briefing: Briefing | null = null;
    if (config.ai) briefing = await aiPlan(intake, ws.profile ?? null);
    await minWait;
    // New answers mean a new profile: clear old matches so Who fits re-scouts against it.
    update((w) => ({ ...w, intake, briefing: briefing ?? buildBriefing(intake), slides: null, grantAnswers: null, targets: [], scoutedAt: null, scoutSource: null }));
    setMode("plan");
    setAskAll(false);
    setBuilding(false);
    celebrate("Here's your route. I've put it in the order that gives you the best odds.", null, true);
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
        onCancel={ws.briefing ? () => setMode("plan") : undefined}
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
        onBack={() => setMode(ws.briefing && askAll ? "plan" : "sources")}
        onDone={(i) => void makePlan(i)}
      />
    );
  }

  return (
    <PlanView
      onEditProfile={() => setMode("sources")}
      onEditAnswers={() => {
        setAskAll(true);
        setMode("gaps");
      }}
    />
  );
}

const WHEN_LABEL: Record<RouteStep["when"], string> = { now: "Now", next: "Next", later: "Then" };

function PlanView({ onEditProfile, onEditAnswers }: { onEditProfile: () => void; onEditAnswers: () => void }) {
  const { ws } = useWorkspace();
  const b = ws.briefing!;
  const i = ws.intake;
  const p = ws.profile;
  const region = regionOf(i);
  // Plans written before the route and insights existed get them from the rules.
  const path = b.path?.length ? b.path : buildPath(i, b.primary, b.secondary);
  const insights = b.insights?.length ? b.insights : buildInsights(i);
  const steps = buildReadiness(ws);
  const next = nextBestStep(steps);
  const accent = p?.colors[0];

  const take = next
    ? `Start with ${routeName(b.primary, region).toLowerCase().replace("seis", "SEIS")}. Your next best move is "${next.label.toLowerCase()}", and it takes ${next.time.toLowerCase()}.`
    : "You've got everything backers usually check for this stage. Go to Who fits and start with the top three.";

  return (
    <div>
      <PageHeader
        eyebrow="Your funding route"
        title={i.companyName ? `${i.companyName}: here's your route.` : "Here's your route."}
        actions={
          <>
            <button className="btn-ghost" onClick={onEditAnswers}>Change answers</button>
            <Link href="/workspace/scout" className="btn-primary">See who fits →</Link>
          </>
        }
      >
        <span className="text-ink-400">
          {STAGE_SHORT[i.stage] ?? ""} · {STATUS_LABEL[i.status] ?? ""} · {i.location || "Location not set"} · Looking for {formatGBP(i.ask)}
        </span>
      </PageHeader>

      {/* Profile strip: what every step is built from */}
      <div className="card mb-8 flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <LogoTile url={p?.logoUrl} name={p?.name || i.companyName} color={accent} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium text-ink">{p?.oneLiner || i.building}</p>
          <p className="text-xs text-ink-400">
            {p?.foundAt ? "Built from your website" + (p.company.number ? " and Companies House" : "") + ", checked by you." : "Built from your answers."} Your plan, matches and pitch all use this.
          </p>
        </div>
        {p?.colors.length ? (
          <div className="flex gap-1">
            {p.colors.map((c) => (
              <span key={c} className="h-5 w-5 rounded-md border border-ink-100" style={{ background: c }} title={c} />
            ))}
          </div>
        ) : null}
        <button className="btn-link" onClick={onEditProfile}>{p?.foundAt ? "Update profile" : "Add your website"}</button>
      </div>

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
