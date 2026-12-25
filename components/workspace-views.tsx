"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { HeardFrom } from "@/components/heard-from";
import { BusinessesCard } from "@/components/businesses";
import { FoundStep, GapQuestions, LogoTile, LanguagePicker, SourcesStep, emptyProfile, fmtDate, gapsFor } from "@/components/onboarding";
import { PartnerNote, Thinking, usePartner } from "@/components/partner";
import { PrefsCard, RouteCheckCard } from "@/components/preferences";
import { ReadinessPath } from "@/components/readiness";
import { Loading, PageHeader } from "@/components/ui";
import { BUCKETS, buildBriefing, buildInsights, buildPath, regionOf, routeName, STAGE_SHORT } from "@/lib/briefing";
import { askFull, askText, countryOf, languageName, statusLabel } from "@/lib/native";
import { buildReadiness, nextBestStep } from "@/lib/readiness";
import { coverage } from "@/lib/proof";
import { splitOutreach } from "@/lib/reach";
import { useWorkspace } from "@/lib/store";
import { EMPTY_FACTS } from "@/lib/research";
import { useProof } from "@/lib/use-proof";
import type { Briefing, CompanyProfile, FundingPrefs, Intake, PitchFacts, RouteStep, Workspace } from "@/lib/types";

/**
 * The workspace is a set of separate tools around one company profile, not a numbered
 * journey. Home shows each tool and what it has made so far; Plan, Profile and the tools
 * each have their own page. Setting up (website, found, gap questions) runs wherever the
 * founder starts it, and lands back on the page they came from.
 */

async function aiPlan(intake: Intake, profile: CompanyProfile | null): Promise<{ briefing: Briefing; prefs?: FundingPrefs } | null> {
  try {
    const r = await fetch("/api/ai/briefing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ intake, profile }) });
    if (!r.ok) return null;
    const data = (await r.json()) as { briefing?: Briefing; prefs?: FundingPrefs };
    return data.briefing ? { briefing: data.briefing, prefs: data.prefs } : null;
  } catch {
    return null;
  }
}

const PLAN_LINES = [
  "Reading your answers…",
  "Working out which funding you can apply for today…",
  "Checking which tax reliefs and schemes apply to you…",
  "Putting your plan in order…",
];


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
      status: registered ? "uk_ltd" : p.company.status || i.status,
      spend: i.spend || (p.spend ?? "").trim(),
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
const lowerFirst = (t: string) => (/^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));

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

  /** `prefsOnly`: only the kinds of funding they'd like changed, so their documents and matches stay, and the matches are put in a new order next time they open. */
  const makePlan = async (answers: Intake, prefsOnly = false, newLanguage = false) => {
    const first = !ws.briefing;
    setBuilding(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    const minWait = new Promise((r) => setTimeout(r, PLAN_LINES.length * 650 + 300));
    // Claude writes the plan when it's switched on; the built-in rules are the backup.
    const written = config.ai ? await aiPlan(answers, ws.profile ?? null) : null;
    await minWait;
    // Claude also reads which kinds of funding they'd like from what they wrote, and that is saved with their answers.
    const intake = written?.prefs && answers.prefs ? { ...answers, prefs: written.prefs } : answers;
    const briefing = written?.briefing ?? buildBriefing(intake);
    // New answers mean a new profile: clear old matches so Funding matches searches again against it.
    if (prefsOnly) update((w) => ({ ...w, intake: { ...w.intake, prefs: intake.prefs, speak: intake.speak }, briefing, scoutedAt: null }));
    else update((w) => ({ ...w, intake, briefing, slides: null, grantAnswers: null, targets: [], scoutedAt: null, scoutSource: null }));
    setMode("view");
    setAskAll(false);
    setBuilding(false);
    celebrate(
      first ? "Your funding plan is ready. I'll use the same answers to find funders and write your pitch documents." : newLanguage ? (written ? "Your funding plan is ready in the language you chose." : "I couldn't write your plan in that language just now, so it's in English. Try again in a few minutes.") : prefsOnly ? "Your funding plan is updated. Open Funding matches to see them in the new order." : "Your answers are saved, and your funding plan is updated.",
      null,
      true,
    );
  };

  if (current === "sources")
    return (
      <SourcesStep
        initial={ws.profile ?? null}
        speak={ws.intake.speak}
        onSpeak={config.ai ? (speak) => update((w) => ({ ...w, intake: { ...w.intake, speak } })) : undefined}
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
        canSpeak={config.ai}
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
  if (view === "plan") return <PlanView onEditAnswers={editAnswers} onSavePrefs={(prefs) => void makePlan({ ...ws.intake, prefs }, true)} onSpeak={config.ai ? (speak) => void makePlan({ ...ws.intake, speak }, true, true) : undefined} />;
  if (view === "profile") return <ProfileView onEditProfile={editProfile} onEditAnswers={editAnswers} />;
  return (
    <>
      <HomeView />
      <HeardFrom />
    </>
  );
}

function Summary() {
  const { ws } = useWorkspace();
  const i = ws.intake;
  return (
    <span className="text-ink-400">
      {[STAGE_SHORT[i.stage], statusLabel(i), i.location || "Location not set", i.ask ? `Looking for ${askText(i)}` : ""].filter(Boolean).join(" · ")}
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
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-[15px] font-medium text-ink">{p?.oneLiner || i.building}</p>
        <p className="text-xs text-ink-400">
          {p?.foundAt ? `From ${[p.said && "what you told me", p.website && !p.said && "your website", p.company.number && "Companies House"].filter(Boolean).join(" and ") || "what you gave me"}, checked by you.` : "From your answers."} I use this for your plan, matches and documents.
        </p>
      </div>
      <Link href="/workspace/profile" className="btn-link">See or change your profile</Link>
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
    <ToolCard title="Why invest in you" gives="A short answer that tells investors why they should choose you, written from what you've done." href="/workspace/why-you" cta={answer ? "See my answer" : "Write my answer"}>
      {answer && !answer.stale ? (
        <p className="border-l-2 border-mint pl-3 text-[15px] font-medium leading-relaxed text-ink">{answer.headline}</p>
      ) : (
        <p className="text-sm text-ink-600">{loading ? "Looking…" : items.length ? `You've answered ${checks.filter((c) => c.ok).length} of the ${checks.length} things investors want to know about you.` : "Not started yet. Answer two short questions about yourself and I can write it."}</p>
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

  const { people, forms } = splitOutreach(ws);
  const drafts = people.filter((o) => o.status === "Draft" || o.status === "Queued").length;
  const sent = people.filter((o) => o.status === "Sent / Applied").length;
  const replies = people.filter((o) => o.status === "Reply / Meeting").length;
  const deck = !!ws.slides?.length;
  const summary = !!ws.summary;
  const grant = !!ws.grantAnswers?.length;
  const funders = ws.targets.length;
  const apps = ws.applications ?? [];
  const savedForms = forms.filter((o) => !apps.some((a) => a.targetId === o.targetId)).length;

  return (
    <div>
      <PageHeader eyebrow="Home" title={i.companyName || "Your workspace"}>
        <Summary />
      </PageHeader>

      <CompanyStrip className="mb-6" />

      {next && (
        <PartnerNote className="mb-8 max-w-2xl">
          Next on your list: <strong className="font-semibold">{lowerFirst(next.label)}</strong>. Time needed: {lowerFirst(next.time)}.{" "}
          <Link href="/workspace/plan" className="underline underline-offset-2">See how to do it</Link>
        </PartnerNote>
      )}

      <RouteCheckCard className="mb-6" />

      <div className="grid gap-4 md:grid-cols-2">
        <ToolCard title="Funding plan" gives="Which funding to go for first, and a checklist of what funders look at before they say yes." href="/workspace/plan" cta="Open plan">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-mint-700">Go for this first</p>
          <p className="mt-0.5 font-medium text-ink">{path[0]?.title || routeName(b.primary, region)}</p>
          <div className="mt-4 flex items-baseline justify-between gap-3 text-sm">
            <span className="text-ink-600">What funders check</span>
            <span className="font-medium text-ink">{inPlace} of {steps.length} done</span>
          </div>
          <div className="mt-2"><Meter value={inPlace} of={steps.length} /></div>
        </ToolCard>

        <ToolCard
          title="Funding matches"
          gives="Investors and grants that match your business, and the reason each one matches."
          href="/workspace/scout"
          cta={funders ? "See funders" : "Find funders"}
        >
          {funders ? (
            <div className="flex gap-8">
              <Stat n={funders} label="found for you" />
              <Stat n={people.length + apps.length + savedForms} label="on your shortlist" />
            </div>
          ) : (
            <p className="text-sm text-ink-600">Not searched yet. It takes about a minute and uses your profile.</p>
          )}
          {ws.scoutedAt && <p className="mt-3 text-xs text-ink-400">Last searched {new Date(ws.scoutedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>}
        </ToolCard>

        <WhyYouCard />

        <ToolCard title="Pitch pack" gives="Your pitch deck, one-page summary and grant answers, written from your profile and ready to download." href="/workspace/pitch" cta={deck || summary || grant ? "Open pitch pack" : "Make my pitch pack"}>
          <ul className="space-y-2">
            <Made ok={deck}>Pitch deck</Made>
            <Made ok={summary}>One-page summary</Made>
            <Made ok={grant}>Grant application answers</Made>
          </ul>
        </ToolCard>

        <ToolCard
          title="Apply"
          gives="For grants and programmes with a form. I draft every answer, you submit it on their site."
          href="/workspace/apply"
          cta={apps.length ? "Open applications" : "Start an application"}
        >
          {apps.length ? (
            <div className="flex gap-8">
              <Stat n={apps.filter((a) => a.status !== "submitted").length} label="in progress" />
              <Stat n={apps.filter((a) => a.status === "submitted").length} label="submitted" />
            </div>
          ) : (
            <p className="text-sm text-ink-600">{savedForms ? `${savedForms} grant${savedForms === 1 ? "" : "s"} saved. You haven't started an application yet.` : "No applications yet. Start from any grant in Funding matches, or type in a grant's name."}</p>
          )}
        </ToolCard>

        <ToolCard title="Outreach" gives="For investors. I write the message, you send it from your own email, and I track who replied." href="/workspace/outreach" cta="Open outreach">
          {people.length ? (
            <div className="flex gap-8">
              <Stat n={drafts} label="to send" />
              <Stat n={sent} label="waiting" />
              <Stat n={replies} label={replies === 1 ? "reply" : "replies"} />
            </div>
          ) : (
            <p className="text-sm text-ink-600">Nothing here yet. Choose an investor in Funding matches and I&apos;ll write the first message.</p>
          )}
        </ToolCard>
      </div>
    </div>
  );
}

/* ---------- Plan: the funding plan and the checklist ---------- */

const WHEN_LABEL: Record<RouteStep["when"], string> = { now: "Do this now", next: "Do this next", later: "Do this later" };

function PlanView({ onEditAnswers, onSavePrefs, onSpeak }: { onEditAnswers: () => void; onSpeak?: (id: string) => void; onSavePrefs: (p: FundingPrefs) => void }) {
  const { ws } = useWorkspace();
  const b = ws.briefing!;
  const i = ws.intake;
  const region = regionOf(i);
  // Plans written before the route and insights existed get them from the rules.
  const path = b.path?.length ? b.path : buildPath(i, b.primary, b.secondary);
  const insights = b.insights?.length ? b.insights : buildInsights(i);
  const next = nextBestStep(buildReadiness(ws));

  const take = next
    ? `Next on your list: ${lowerFirst(next.label)}. Time needed: ${lowerFirst(next.time)}. The steps are in the checklist below.`
    : "You have everything funders usually check at your stage. Open Funding matches and contact the top three.";

  return (
    <div>
      <PageHeader
        eyebrow="Funding plan"
        title={i.companyName ? `Funding plan for ${i.companyName}` : "Your funding plan"}
        actions={
          <>
            <button className="btn-ghost" onClick={onEditAnswers}>Change answers</button>
            <Link href="/workspace/scout" className="btn-primary">See my funding matches →</Link>
          </>
        }
      >
        <Summary />
      </PageHeader>

      <PartnerNote className="mb-8 max-w-2xl">{take}</PartnerNote>

      <PrefsCard onSave={onSavePrefs} />
      <RouteCheckCard className="mb-6" />
      {onSpeak && <LanguagePicker className="mb-6" value={i.speak} country={countryOf(i.location)} onChange={onSpeak} />}

      {/* The route, in order */}
      <section dir="auto" lang={b.source === "ai" ? i.speak : undefined} className="card anim-rise overflow-hidden">
        <div className="bg-ink px-6 py-7 text-white sm:px-8">
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-mint">
            Which funding to go for, in order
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
            <h3 className="text-sm font-semibold text-ink">Why I recommend starting there</h3>
            <ul className="stagger mt-3 space-y-3">
              {b.why.map((w, k) => (
                <li key={k} className="flex gap-3 text-[15px] leading-relaxed" style={{ ["--i" as string]: k + 3 }}>
                  <svg viewBox="0 0 20 20" className="mt-1 h-4 w-4 shrink-0 text-mint" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                  {w}
                </li>
              ))}
            </ul>
            <div className="mt-5 rounded-xl bg-paper px-4 py-3.5 text-sm leading-relaxed text-ink-600">
              <strong className="font-semibold text-ink">What to leave for later:</strong> {b.notYet}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Useful facts about funding</h3>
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
        <span className="text-ink-400">I use these details for your funding plan, funding matches, pitch documents and messages. Change something here and new work uses it.</span>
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
            <Fact label="Your customers">{p?.customer}</Fact>
            <Fact label="The problem you solve">{p?.problem}</Fact>
            <Fact label="Results so far">{p?.traction || ws.pitchFacts?.traction}</Fact>
            <Fact label="Team">{p?.team || ws.pitchFacts?.team}</Fact>
            <Fact label="What you'd spend funding on">{i.spend}</Fact>
            <Fact label="Website">{link(p?.website)}</Fact>
            <Fact label="LinkedIn">{link(p?.linkedin)}</Fact>
          </dl>
        </section>

        <aside className="space-y-4">
          <BusinessesCard />
          <section className="card p-5">
            <h2 className="text-sm font-semibold text-ink">Your business today</h2>
            <dl className="mt-2 text-sm">
              {[
                ["Stage", STAGE_SHORT[i.stage]],
                ["Registered as", statusLabel(i)],
                ["Based in", i.location],
                ["Funding needed", i.ask ? askFull(i) : ""],
                ["Would move country for funding", !i.moveTo ? "" : i.moveTo === "no" ? "No" : i.moveTo === "anywhere" ? "Yes, anywhere" : `Yes: ${i.moveTo}`],
                ["Advice language", languageName(i.speak) || "English"],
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
