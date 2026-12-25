"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Thinking, usePartner } from "@/components/partner";
import { ResearchStrip } from "@/components/research";
import { CopyButton, EmptyState, HowItWorks, Loading, PageHeader } from "@/components/ui";
import {
  applicationText,
  bracketsIn,
  countOf,
  daysUntil,
  DRAFT_BATCH,
  fallbackAnswer,
  finalTasks,
  countedApplications,
  FREE_APPLICATION_LIMIT,
  PRO_APPLICATIONS_A_MONTH,
  newApplication,
  progressOf,
  rid,
  splitQuestions,
  STANDARD_QUESTIONS,
  toQuestions,
} from "@/lib/apply";
import { contactUrl, isApplication, splitOutreach } from "@/lib/reach";
import { applicationKey } from "@/lib/research";
import { useWorkspace } from "@/lib/store";
import type { Application, ApplicationOutcome, AppQuestion, AppTask, OutreachItem, Target, TaskKind, VideoScript, Workspace } from "@/lib/types";

/** What the server needs to write as this founder: the plan answers, the story and a trimmed profile. */
function contextOf(ws: Workspace, a: Application) {
  const p = ws.profile;
  return {
    intake: ws.intake,
    facts: ws.pitchFacts,
    profile: p
      ? { website: p.website, oneLiner: p.oneLiner, customer: p.customer, problem: p.problem, description: p.description, traction: p.traction, team: p.team, sector: p.sector, company: p.company }
      : undefined,
    programme: a.programme,
    funder: a.funder,
    about: a.about,
    researchKey: applicationKey(a),
  };
}

const OUTCOME: Record<ApplicationOutcome, { label: string; next: string }> = {
  interview: { label: "Interview", next: "Reread your answers before you talk to them: the questions usually start there. Have your numbers and your budget to hand." },
  won: { label: "Won it", next: "Read the offer letter before you spend anything. Many grants only cover costs from an agreed start date, and pay you back after you've spent." },
  no: { label: "Not this time", next: "Ask them for feedback. Then reuse your answers here for the next one: most of the work is already done." },
};

const TASK_ICON: Record<TaskKind, string> = { document: "📄", video: "🎥", eligibility: "✔︎", deadline: "📅", account: "🔑", other: "•" };

export default function ApplyPage() {
  const { ws, update, ready, isPro, openUpgrade } = useWorkspace();
  const { say } = usePartner();
  const [openId, setOpenId] = useState<string | null>(null);
  const handled = useRef(false);
  const apps = ws.applications ?? [];

  const used = countedApplications(apps, isPro ? "pro" : "free");
  const canStartAnother = used < (isPro ? PRO_APPLICATIONS_A_MONTH : FREE_APPLICATION_LIMIT);

  const saved = splitOutreach(ws).forms.filter((o) => !apps.some((a) => a.targetId && a.targetId === o.targetId));

  const start = (init: Partial<Application>) => {
    if (!canStartAnother) {
      if (isPro) say(`Pro covers ${PRO_APPLICATIONS_A_MONTH} new applications every 30 days, and you've started ${PRO_APPLICATIONS_A_MONTH}. Keep going on those; a new one opens up as the oldest passes 30 days.`);
      else openUpgrade(`The free plan covers ${FREE_APPLICATION_LIMIT} application from start to finish. Go Pro for up to ${PRO_APPLICATIONS_A_MONTH} a month.`);
      return;
    }
    const a = newApplication(init);
    update((w) => ({ ...w, applications: [a, ...(w.applications ?? [])] }));
    setOpenId(a.id);
  };

  // Opened from a Who fits card (?target=) or a link to one application (?id=).
  useEffect(() => {
    if (!ready || handled.current) return;
    handled.current = true;
    const qs = new URLSearchParams(window.location.search);
    const id = qs.get("id");
    const targetId = qs.get("target");
    if (id && apps.some((a) => a.id === id)) setOpenId(id);
    else if (targetId) {
      const existing = apps.find((a) => a.targetId === targetId);
      const t = ws.targets.find((x) => x.id === targetId);
      if (existing) setOpenId(existing.id);
      else if (t) start(fromTarget(t));
    }
    if (id || targetId) window.history.replaceState(null, "", "/workspace/apply");
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return <Loading />;
  if (!ws.briefing)
    return (
      <EmptyState
        title="Set up your profile first"
        body="It takes a couple of minutes. Then I can draft every answer on a grant form from what you've told me, and only leave the gaps for you."
        action={<Link href="/workspace" className="btn-primary">Set up your profile</Link>}
      />
    );

  const open = apps.find((a) => a.id === openId);
  if (open) return <ApplicationView key={open.id} app={open} onBack={() => setOpenId(null)} />;

  return (
    <div>
      <PageHeader
        eyebrow="Apply"
        title="Apply for grants and programmes"
      >
        For money you win by filling in a form: grants, accelerators, prizes. I write the answers, and you submit them on the funder&apos;s own site. Writing to an investor instead? That&apos;s <Link href="/workspace/outreach" className="underline underline-offset-2">Outreach</Link>.
      </PageHeader>
      <HowItWorks
        open={!apps.some((a) => a.questions.length > 0)}
        steps={[
          { title: "Pick a grant", body: "Choose one from your list or type its name. Give me its questions: I can read them from its page, or you paste them." },
          { title: "I draft every answer", body: "Written from your profile, inside each word limit. I show you what's missing, and list what to have ready, like documents or a video." },
          { title: "You paste and submit", body: "Copy each answer into the funder's form and press submit there. The form needs your login and your word that it's true, so I can't press it for you." },
        ]}
        expect="You finish with a complete application, sent by you. The funder then contacts you directly, often weeks later, with a no, an interview or an offer. Tell me here and I'll help with what's next."
      />
      <StartCard targets={ws.targets.filter((t) => isApplication(t) && !saved.some((o) => o.targetId === t.id))} apps={apps} onStart={start} locked={!canStartAnother} isPro={isPro} used={used} />

      {saved.length > 0 && (
        <SavedForms
          items={saved}
          locked={!canStartAnother}
          onStart={(o) => {
            const t = ws.targets.find((x) => x.id === o.targetId);
            start(t ? fromTarget(t) : { programme: o.targetName, funder: o.targetOrg, url: contactUrl(o.contact) ?? "", targetId: o.targetId });
          }}
          onRemove={(o) => confirm(`Remove ${o.targetName}? Its earlier draft will be deleted.`) && update((w) => ({ ...w, outreach: w.outreach.filter((x) => x.id !== o.id) }))}
        />
      )}

      {apps.length > 0 && (
        <div className="mt-8 space-y-3">
          <h2 className="font-display text-lg font-semibold">Your applications</h2>
          {apps.map((a) => {
            const p = progressOf(a);
            const days = daysUntil(a.deadline);
            return (
              <div key={a.id} className="card flex flex-wrap items-center gap-4 p-4 sm:p-5">
                <button className="min-w-0 flex-1 text-left" onClick={() => setOpenId(a.id)}>
                  <p className="font-display text-lg font-semibold">{a.programme || "Untitled application"}</p>
                  <p className="text-sm text-ink-400">
                    {a.status === "submitted"
                      ? `Submitted ${a.submittedAt ? new Date(a.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}`
                      : p.questions
                        ? `${p.done} of ${p.questions} answers ready · ${p.tasksDone} of ${p.tasks} things ready`
                        : "Questions not added yet"}
                    {days !== null && a.status !== "submitted" && <> · {days >= 0 ? `closes in ${days} day${days === 1 ? "" : "s"}` : "deadline passed"}</>}
                  </p>
                </button>
                <span className={`chip ${a.status === "submitted" ? "bg-mint text-white" : "bg-ink-50 text-ink-600"}`}>{a.outcome ? OUTCOME[a.outcome].label : a.status === "submitted" ? "Submitted" : a.status === "drafted" ? "Drafted" : "Started"}</span>
                <button className="btn-ghost !py-1.5 text-xs" onClick={() => setOpenId(a.id)}>Open</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Grants saved while Outreach still held them. Nothing is lost: the earlier draft stays readable here and inside the application. */
function SavedForms({ items, locked, onStart, onRemove }: { items: OutreachItem[]; locked: boolean; onStart: (o: OutreachItem) => void; onRemove: (o: OutreachItem) => void }) {
  return (
    <div className="mt-8 space-y-3">
      <h2 className="font-display text-lg font-semibold">Saved earlier</h2>
      {items.map((o) => {
        const sent = o.status === "Sent / Applied" || o.status === "Reply / Meeting";
        return (
          <div key={o.id} className="card p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-semibold">{o.targetName}</p>
                <p className="text-sm text-ink-400">{o.status === "Reply / Meeting" ? "They replied" : sent ? "Submitted" : "Not started yet"}{o.targetOrg && ` · ${o.targetOrg}`}</p>
              </div>
              {!sent && <button className="btn-primary !py-2 text-[13px]" onClick={() => onStart(o)}>{locked ? "Start another" : "Start application"}</button>}
            </div>
            {o.reply?.summary && <p className="mt-2 text-sm text-ink-600">{o.reply.summary} {o.reply.nextStep}</p>}
            <EarlierDraft item={o} />
            <button className="mt-2 text-xs text-ink-400 underline underline-offset-2 hover:text-ink" onClick={() => onRemove(o)}>Remove</button>
          </div>
        );
      })}
    </div>
  );
}

function EarlierDraft({ item }: { item: OutreachItem }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-medium text-ink-600 hover:text-ink">Your earlier draft</summary>
      <p className="mb-2 mt-3 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl bg-paper p-4 leading-relaxed text-ink-600">{item.body}</p>
      <CopyButton text={item.body} label="Copy draft" />
    </details>
  );
}

function fromTarget(t: Target): Partial<Application> {
  return {
    programme: t.name,
    funder: t.org && t.org !== t.name ? t.org : "",
    url: t.channel === "Application Portal" && /^https?:/.test(t.contact) ? t.contact : t.sourceUrl ?? "",
    targetId: t.id,
    about: t.thesis ?? "",
  };
}

function StartCard({ targets, apps, onStart, locked, isPro, used }: { targets: Target[]; apps: Application[]; onStart: (a: Partial<Application>) => void; locked: boolean; isPro: boolean; used: number }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const fresh = targets.filter((t) => !apps.some((a) => a.targetId === t.id));
  return (
    <div className="card p-5 sm:p-6">
      <h2 className="font-display text-xl font-semibold">Start an application</h2>
      <p className="mt-1 text-sm text-ink-400">
        {isPro
          ? `Pro covers ${PRO_APPLICATIONS_A_MONTH} new applications every 30 days. You've started ${used}.`
          : `Free covers ${FREE_APPLICATION_LIMIT} application, start to finish. Pro: up to ${PRO_APPLICATIONS_A_MONTH} a month.`}
      </p>
      {fresh.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-medium">From your Who fits list</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {fresh.slice(0, 8).map((t) => (
              <button key={t.id} className="chip bg-mint-50 !px-3 !py-1.5 text-sm text-mint-700 hover:bg-mint-100" onClick={() => onStart(fromTarget(t))}>
                {t.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <form
        className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onStart({ programme: name.trim(), url: url.trim() });
          setName("");
          setUrl("");
        }}
      >
        <label className="text-sm">
          <span className="font-medium">{fresh.length ? "Or type its name" : "Grant or programme name"}</span>
          <input className="input mt-1.5" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Start-Up Chile" maxLength={200} />
        </label>
        <label className="text-sm">
          <span className="font-medium">Link to its page <span className="font-normal text-ink-400">(optional)</span></span>
          <input className="input mt-1.5" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" maxLength={1000} />
        </label>
        <button className="btn-primary self-end" disabled={!name.trim()}>
          {locked ? (isPro ? "Monthly limit reached" : "Upgrade to start another") : "Start"}
        </button>
      </form>
    </div>
  );
}

/* ---------- One application ---------- */

function ApplicationView({ app, onBack }: { app: Application; onBack: () => void }) {
  const { ws, update, config, openUpgrade } = useWorkspace();
  const { say, celebrate } = usePartner();
  const ai = config.ai;
  const [busy, setBusy] = useState<null | "read" | "draft" | "video">(null);
  const [drafted, setDrafted] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [improving, setImproving] = useState<string | null>(null);
  const submitBtn = useRef<HTMLButtonElement>(null);

  const company = ws.intake.companyName || ws.profile?.name || "your company";
  const patch = (fn: (a: Application) => Application) =>
    update((w) => ({ ...w, applications: (w.applications ?? []).map((x) => (x.id === app.id ? { ...fn(x), updatedAt: new Date().toISOString() } : x)) }));
  const setQ = (id: string, p: Partial<AppQuestion>) => patch((a) => ({ ...a, questions: a.questions.map((q) => (q.id === id ? { ...q, ...p } : q)) }));
  const setTask = (id: string, p: Partial<AppTask>) => patch((a) => ({ ...a, tasks: a.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) }));

  async function call(payload: object): Promise<Record<string, unknown> | null> {
    try {
      const r = await fetch("/api/apply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ appId: app.id, programme: app.programme, ...payload }) });
      const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (r.status === 402 && data.upgrade) {
        openUpgrade(String(data.error));
        return null;
      }
      if (!r.ok) {
        say(typeof data.error === "string" ? data.error : "That didn't work just now. Try again in a minute.");
        return null;
      }
      return data;
    } catch {
      say("I couldn't reach FundPatnr just now. Check your connection and try again.");
      return null;
    }
  }

  /* Step 2: the questions */
  async function readForm(source: "page" | "pasted") {
    if (!ai) {
      const rows = splitQuestions(pasted);
      if (!rows.length) return say("I couldn't find questions in that. Put each question on its own line.");
      patch((a) => ({ ...a, questions: toQuestions(rows), source: "pasted", tasks: a.tasks.length ? a.tasks : finalTasks(a) }));
      setPasteOpen(false);
      return;
    }
    setBusy("read");
    const data = await call({ kind: "read", url: app.url, pasted: source === "pasted" ? pasted : "" });
    setBusy(null);
    if (!data) {
      if (source === "page") setPasteOpen(true);
      return;
    }
    const f = data.form as {
      programme: string; funder: string; about: string; deadline?: string; deadlineNote?: string;
      questions: Omit<AppQuestion, "id" | "answer" | "done">[]; tasks: Omit<AppTask, "id" | "done">[]; eligibility: string[];
      video?: { seconds: number; brief: string };
    };
    if (!f.questions.length) {
      patch((a) => ({ ...a, about: a.about || f.about, funder: a.funder || f.funder, deadline: a.deadline ?? f.deadline, deadlineNote: a.deadlineNote ?? f.deadlineNote, eligibility: f.eligibility.length ? f.eligibility : a.eligibility }));
      setPasteOpen(true);
      say("That page describes the grant but doesn't show the form's questions. Paste them here, or use the usual grant questions for now.");
      return;
    }
    patch((a) => {
      const next: Application = {
        ...a,
        programme: a.programme || f.programme,
        funder: a.funder || f.funder,
        about: f.about || a.about,
        deadline: f.deadline ?? a.deadline,
        deadlineNote: f.deadlineNote ?? a.deadlineNote,
        source,
        questions: f.questions.map((q) => ({ ...q, id: rid(), answer: "", done: false })),
        eligibility: f.eligibility,
        tasks: f.tasks.map((t) => ({ ...t, id: rid(), done: false })),
        ...(f.video ? { video: { seconds: f.video.seconds, brief: f.video.brief, parts: [], tips: [], by: "rules" as const, createdAt: "" } } : {}),
      };
      return { ...next, tasks: [...next.tasks, ...finalTasks(next)] };
    });
    setPasteOpen(false);
    say(`Found ${f.questions.length} question${f.questions.length === 1 ? "" : "s"}${f.tasks.length ? ` and ${f.tasks.length} thing${f.tasks.length === 1 ? "" : "s"} to have ready` : ""}.`);
  }

  function useStandard() {
    patch((a) => ({ ...a, source: "standard", questions: toQuestions(STANDARD_QUESTIONS), tasks: a.tasks.length ? a.tasks : finalTasks(a) }));
  }

  /* Step 3: drafting, in small batches so each one finishes quickly */
  async function draftAll(redo = false) {
    const todo = app.questions.filter((q) => q.kind !== "you" && (redo || !q.answer.trim()));
    if (!todo.length) return;
    if (!ai) {
      patch((a) => ({ ...a, status: "drafted", questions: a.questions.map((q) => (todo.some((t) => t.id === q.id) ? { ...q, answer: fallbackAnswer(q, ws.intake, ws.profile), by: "rules" } : q)) }));
      return;
    }
    setBusy("draft");
    setDrafted(0);
    const ctx = contextOf(ws, app);
    const earlier: { question: string; answer: string }[] = app.questions.filter((q) => q.answer.trim() && !todo.includes(q)).map((q) => ({ question: q.question, answer: q.answer }));
    let n = 0;
    for (let i = 0; i < todo.length; i += DRAFT_BATCH) {
      const batch = todo.slice(i, i + DRAFT_BATCH);
      const data = await call({ kind: "draft", ...ctx, questions: batch, earlier: earlier.slice(-12) });
      if (!data) break;
      const answers = data.answers as { id: string; answer: string; note: string; missing: { what: string; how: string }[] }[];
      patch((a) => ({
        ...a,
        questions: a.questions.map((q) => {
          const d = answers.find((x) => x.id === q.id);
          return d ? { ...q, answer: d.answer, note: d.note || undefined, missing: d.missing, by: "ai", done: false } : q;
        }),
      }));
      for (const d of answers) {
        const q = batch.find((b) => b.id === d.id);
        if (q && d.answer) earlier.push({ question: q.question, answer: d.answer });
      }
      n += batch.length;
      setDrafted(n);
    }
    setBusy(null);
    if (n >= todo.length) {
      patch((a) => ({ ...a, status: a.status === "submitted" ? a.status : "drafted" }));
      celebrate("Every answer has a first draft. Now read each one and fill the gaps.");
    }
  }

  async function improve(q: AppQuestion, instruction: string) {
    setImproving(q.id);
    const data = await call({ kind: "improve", ...contextOf(ws, app), question: q, instruction });
    setImproving(null);
    if (data && typeof data.answer === "string") setQ(q.id, { answer: data.answer, by: "ai", done: false });
  }

  async function writeVideo(seconds: number, brief: string) {
    if (!ai) return say("The video script needs you signed in, with Claude switched on.");
    setBusy("video");
    const data = await call({ kind: "video", ...contextOf(ws, app), seconds, brief });
    setBusy(null);
    if (data?.video) patch((a) => ({ ...a, video: data.video as VideoScript }));
  }

  function heardBack(k: ApplicationOutcome) {
    patch((a) => ({ ...a, outcome: a.outcome === k ? undefined : k }));
    if (k !== "no" && app.outcome !== k) celebrate(k === "won" ? `You won ${app.programme || "it"}. That's money for ${company}.` : "They want to talk. That's a real step.", null, true);
  }

  function submitted() {
    const now = new Date().toISOString();
    update((w) => ({
      ...w,
      applications: (w.applications ?? []).map((x) => (x.id === app.id ? { ...x, status: "submitted", submittedAt: now, updatedAt: now } : x)),
      outreach: app.targetId ? w.outreach.map((o) => (o.targetId === app.targetId && o.status !== "Reply / Meeting" ? { ...o, status: "Sent / Applied", updatedAt: now } : o)) : w.outreach,
    }));
    celebrate(`Application sent to ${app.programme || "the funder"}. That's a real step.`, submitBtn.current, true);
  }

  const earlier = app.targetId ? splitOutreach(ws).forms.find((o) => o.targetId === app.targetId) : undefined;
  const p = progressOf(app);
  const days = daysUntil(app.deadline);
  const gapsLeft = app.questions.reduce((n, q) => n + bracketsIn(q.answer).length, 0);
  const sections = app.questions.reduce<string[]>((xs, q) => (xs.includes(q.section) ? xs : [...xs, q.section]), []);
  const hasVideo = !!app.video || app.tasks.some((t) => t.kind === "video");
  const toDraft = app.questions.filter((q) => q.kind !== "you" && !q.answer.trim()).length;

  const download = () => {
    const blob = new Blob([applicationText(app, company)], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(app.programme || "application").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-answers.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <button className="btn-link mb-4 text-ink-600" onClick={onBack}>← All applications</button>
      <PageHeader eyebrow="Apply" title={app.programme || "Your application"}>
        <p>
          Writing as <strong className="font-semibold text-ink">{company}</strong>.{" "}
          <Link href="/workspace/profile" className="underline underline-offset-2">Not right? Update your profile</Link> first, and every answer follows.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {app.funder && <span className="chip bg-ink-50 text-ink-600">{app.funder}</span>}
          {days !== null && (
            <span className={`chip ${days < 0 ? "bg-ink-50 text-ink-400" : days <= 7 ? "bg-amber-50 text-amber-800" : "bg-mint-50 text-mint-700"}`}>
              {days < 0 ? "Deadline passed" : `Closes in ${days} day${days === 1 ? "" : "s"} (${new Date(app.deadline!).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})`}
            </span>
          )}
          {app.deadlineNote && <span className="chip bg-ink-50 text-ink-600">{app.deadlineNote}</span>}
          {app.questions.length > 0 && <span className="chip bg-ink-50 text-ink-600">{p.done} of {p.questions} answers ready</span>}
        </div>
      </PageHeader>

      {app.programme.trim().length > 2 && app.status !== "submitted" && <ResearchStrip researchKey={applicationKey(app)} form />}

      {/* Step 1: the grant */}
      <Step n={1} title="The grant" done={!!app.programme}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            <span className="font-medium">Name</span>
            <input className="input mt-1.5 text-sm" value={app.programme} maxLength={200} onChange={(e) => patch((a) => ({ ...a, programme: e.target.value }))} />
          </label>
          <label className="text-sm">
            <span className="font-medium">Who runs it</span>
            <input className="input mt-1.5 text-sm" value={app.funder} maxLength={200} onChange={(e) => patch((a) => ({ ...a, funder: e.target.value }))} placeholder="e.g. CORFO" />
          </label>
          <label className="text-sm">
            <span className="font-medium">Link to its page</span>
            <input className="input mt-1.5 text-sm" value={app.url} maxLength={1000} onChange={(e) => patch((a) => ({ ...a, url: e.target.value }))} placeholder="https://" inputMode="url" />
          </label>
        </div>
        {app.eligibility.length > 0 && (
          <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Check you can meet these before you spend time on it</p>
            <ul className="mt-2 space-y-1">{app.eligibility.map((e) => <li key={e} className="flex gap-2"><span>•</span>{e}</li>)}</ul>
          </div>
        )}
        {earlier && <EarlierDraft item={earlier} />}
      </Step>

      {/* Step 2: the questions */}
      <Step n={2} title="Its questions" done={app.questions.length > 0}>
        {busy === "read" ? (
          <Thinking lines={["Reading the grant's page…", "Finding each question and its limit…", "Listing what you'll need ready…"]} interval={2500} compact />
        ) : app.questions.length === 0 ? (
          <div>
            <p className="text-sm text-ink-600">Pick whichever is easiest. You can change it later.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {ai && (
                <ChoiceCard title="Read it from the link" body={app.url ? "I'll open the grant's page and pull out the questions." : "Add the link in step 1 first."} disabled={!app.url} onClick={() => readForm("page")} />
              )}
              <ChoiceCard title="Paste the questions" body="Copy them from the form (or its PDF) and paste them here. Works for forms behind a login." onClick={() => setPasteOpen(true)} />
              <ChoiceCard title="I don't have the form yet" body="Start with the questions most grants ask. Swap in the real ones when the form opens." onClick={useStandard} />
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-600">
            {app.questions.length} question{app.questions.length === 1 ? "" : "s"}
            {app.source === "page" ? " read from the grant's page" : app.source === "pasted" ? " from the form you pasted" : " most grants ask"}.{" "}
            <button className="underline underline-offset-2" onClick={() => setPasteOpen((x) => !x)}>Paste the real questions</button>
            {app.url && ai && <> · <button className="underline underline-offset-2" onClick={() => confirm("Read the questions again from the link? Your current answers will be replaced.") && readForm("page")}>Read the link again</button></>}
          </p>
        )}
        {pasteOpen && busy !== "read" && (
          <div className="mt-4">
            <textarea
              className="input min-h-[180px] text-sm"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={"Paste the form's questions here, with any word limits.\ne.g.\nWhat problem are you solving? (max 200 words)\nDescribe your team."}
              maxLength={60000}
            />
            <div className="mt-2 flex gap-2">
              <button
                className="btn-primary"
                disabled={pasted.trim().length < 10}
                onClick={() => (app.questions.some((q) => q.answer.trim()) && !confirm("Use these questions instead? Your current answers will be replaced.") ? null : readForm("pasted"))}
              >
                Use these questions
              </button>
              <button className="btn-ghost" onClick={() => setPasteOpen(false)}>Cancel</button>
            </div>
          </div>
        )}
      </Step>

      {/* Step 3 and 4: drafting and checking */}
      {app.questions.length > 0 && (
        <Step n={3} title="Your answers" done={p.questions > 0 && p.done === p.questions}>
          {busy === "draft" ? (
            <div>
              <Thinking lines={["Reading your profile and story…", "Matching it to each question…", "Keeping inside every limit…", "Checking every number came from you…"]} interval={4000} compact />
              <p className="mt-2 text-sm text-ink-400">Drafted {drafted} of {app.questions.filter((q) => q.kind !== "you").length}. This takes about a minute for every 8 questions.</p>
            </div>
          ) : toDraft > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn-mint" onClick={() => draftAll(false)}>Draft {toDraft === app.questions.filter((q) => q.kind !== "you").length ? "all my answers" : `the ${toDraft} left`}</button>
              <p className="text-sm text-ink-400">{ai ? "I write from your profile and story, and leave [brackets] where only you know." : "Sign in to have Claude write them. For now I'll set out a frame for each."}</p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-ink-600">
                {gapsLeft ? <>Fill the <strong className="font-semibold">{gapsLeft} [bracket{gapsLeft > 1 ? "s" : ""}]</strong>, then tick each answer when it reads right.</> : p.done === p.questions ? "Every answer is ticked. Nice." : "Read each answer once, then tick it."}
              </span>
              <button className="btn-link text-ink-600" onClick={() => confirm("Draft every answer again? Your edits will be replaced.") && draftAll(true)}>Draft all again</button>
            </div>
          )}

          <div className="mt-5 space-y-8">
            {sections.map((s) => (
              <div key={s}>
                {sections.length > 1 && <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-mint-700">{s}</h3>}
                <div className="space-y-4">
                  {app.questions.filter((q) => q.section === s).map((q) => (
                    <QuestionCard key={q.id} q={q} ai={ai} improving={improving === q.id} onChange={(p) => setQ(q.id, p)} onImprove={(ins) => improve(q, ins)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Step>
      )}

      {/* Step 5: things to have ready */}
      {app.questions.length > 0 && (
        <Step n={4} title="Have these ready" done={p.tasks > 0 && p.tasksDone === p.tasks}>
          <TaskList tasks={app.tasks} onToggle={(id, done) => setTask(id, { done })} onAdd={(label) => patch((a) => ({ ...a, tasks: [...a.tasks, { id: rid(), kind: "other", label, detail: "", done: false }] }))} onRemove={(id) => patch((a) => ({ ...a, tasks: a.tasks.filter((t) => t.id !== id) }))} />
          <VideoHelper video={app.video} required={hasVideo} busy={busy === "video"} ai={ai} onWrite={writeVideo} />
        </Step>
      )}

      {/* Step 6: submit */}
      {app.questions.length > 0 && (
        <Step n={5} title="Paste and submit" done={app.status === "submitted"} last>
          {app.status === "submitted" ? (
            <>
            <p className="text-sm text-mint-700">
              Submitted {app.submittedAt ? new Date(app.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : ""}. Most funders take a few weeks. Keep this page: the answers are a head start on the next grant.
            </p>
            <p className="mt-4 text-sm font-medium">Heard back?</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(Object.keys(OUTCOME) as ApplicationOutcome[]).map((k) => (
                <button key={k} aria-pressed={app.outcome === k} className={`chip !px-3 !py-1.5 text-sm ${app.outcome === k ? "bg-ink text-white" : "bg-ink-50 text-ink-600 hover:bg-ink-100"}`} onClick={() => heardBack(k)}>
                  {OUTCOME[k].label}
                </button>
              ))}
            </div>
            {app.outcome && <p className="mt-3 max-w-2xl text-sm text-ink-600"><strong className="font-medium text-ink">What to do next:</strong> {OUTCOME[app.outcome].next}</p>}
            </>
          ) : (
            <>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-600">
                <li>Open the form on the funder&apos;s site and sign in.</li>
                <li>Copy each answer here and paste it into the matching box. Fill personal details yourself.</li>
                <li>Upload what&apos;s on your list, read it all once, then submit.</li>
              </ol>
              {gapsLeft > 0 && <p className="mt-3 text-sm font-medium text-amber-800">{gapsLeft} [bracket{gapsLeft > 1 ? "s" : ""}] still to fill. Funders reject answers with placeholders left in.</p>}
            </>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {app.url && <a href={app.url} target="_blank" rel="noopener noreferrer" className="btn-ghost">Open the grant&apos;s page ↗</a>}
            <CopyButton text={applicationText(app, company)} label="Copy everything" className="btn-ghost" />
            <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={download}>Download as text</button>
            {app.status !== "submitted" && <button ref={submitBtn} className="btn-primary" onClick={submitted}>I&apos;ve submitted it</button>}
          </div>
        </Step>
      )}

      <div className="mt-10 border-t border-ink-100 pt-4">
        <button
          className="text-xs text-ink-400 underline underline-offset-2 hover:text-ink"
          onClick={() => {
            if (!confirm("Remove this application? Its answers will be deleted.")) return;
            update((w) => ({ ...w, applications: (w.applications ?? []).filter((x) => x.id !== app.id) }));
            onBack();
          }}
        >
          Remove this application
        </button>
      </div>
    </div>
  );
}

function Step({ n, title, done, last, children }: { n: number; title: string; done: boolean; last?: boolean; children: React.ReactNode }) {
  return (
    <section className="relative pb-8 pl-11">
      {!last && <span className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-px bg-ink-100" aria-hidden />}
      <span className={`absolute left-0 top-0 grid h-8 w-8 place-items-center rounded-full text-sm font-semibold ${done ? "bg-mint text-white" : "bg-ink-50 text-ink-600"}`}>
        {done ? "✓" : n}
      </span>
      <h2 className="font-display text-xl font-semibold leading-8">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function ChoiceCard({ title, body, onClick, disabled }: { title: string; body: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button className="card p-4 text-left transition hover:border-ink-300 disabled:opacity-50" onClick={onClick} disabled={disabled}>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-ink-600">{body}</p>
    </button>
  );
}

function QuestionCard({ q, ai, improving, onChange, onImprove }: { q: AppQuestion; ai: boolean; improving: boolean; onChange: (p: Partial<AppQuestion>) => void; onImprove: (instruction: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [ins, setIns] = useState("");
  const n = q.limit ? countOf(q.answer, q.limit.unit) : countOf(q.answer, "words");
  const over = !!q.limit && n > q.limit.n;
  const gaps = bracketsIn(q.answer);

  return (
    <article className={`card p-4 sm:p-5 ${q.done ? "border-mint/40" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium leading-snug">{q.question}</p>
          {q.hint && <p className="mt-1 text-xs text-ink-400">{q.hint}</p>}
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-medium text-ink-600">
          <input type="checkbox" className="h-4 w-4 accent-[#10B981]" checked={q.done} onChange={(e) => onChange({ done: e.target.checked })} />
          Ready
        </label>
      </div>

      {q.kind === "you" ? (
        <p className="mt-3 rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-600">
          Fill this in yourself on the form{q.note ? `: ${q.note}` : "."}
        </p>
      ) : q.kind === "choice" && q.options?.length ? (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2">
            {q.options.map((o) => (
              <button key={o} className={`chip !px-3 !py-1.5 text-sm ${q.answer === o ? "bg-ink text-white" : "bg-ink-50 text-ink-600 hover:bg-ink-100"}`} onClick={() => onChange({ answer: o, by: "founder" })}>
                {o}
              </button>
            ))}
          </div>
          {q.note && <p className="mt-2 text-xs text-ink-400">{q.note}</p>}
        </div>
      ) : (
        <>
          <textarea
            className={`input mt-3 text-sm leading-relaxed ${q.kind === "short" ? "min-h-[56px]" : "min-h-[160px]"}`}
            value={q.answer}
            disabled={improving}
            onChange={(e) => onChange({ answer: e.target.value, by: "founder" })}
            placeholder={q.kind === "short" ? "A few words" : "Your answer"}
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={over ? "font-semibold text-red-600" : "text-ink-400"}>
              {n}{q.limit ? ` / ${q.limit.n}` : ""} {q.limit?.unit === "chars" ? "characters" : "words"}{over ? ": too long, trim it" : ""}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {ai && q.answer.trim() && <button className="btn-link text-xs text-ink-600" onClick={() => setAsking((x) => !x)} disabled={improving}>{improving ? "Rewriting…" : "Improve"}</button>}
              {q.answer.trim() && <CopyButton text={q.answer} />}
            </div>
          </div>
          {asking && !improving && (
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); onImprove(ins); setAsking(false); setIns(""); }}>
              <input className="input !py-2 text-sm" value={ins} onChange={(e) => setIns(e.target.value)} placeholder="e.g. shorter, more about our customers, less formal" maxLength={300} />
              <button className="btn-primary shrink-0 !py-2 text-sm">Rewrite</button>
            </form>
          )}
          {q.note && q.kind !== "write" && <p className="mt-2 text-xs text-ink-400">{q.note}</p>}
        </>
      )}

      {(q.missing?.length || gaps.length > 0) && !q.done && (
        <div className="mt-3 rounded-xl bg-mint-50 p-3 text-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-mint-700">To make it strong</p>
          <ul className="mt-1.5 space-y-2">
            {(q.missing ?? []).map((m) => (
              <li key={m.what}>
                <span className="font-medium text-ink">{m.what}.</span> <span className="text-ink-600">{m.how}</span>
              </li>
            ))}
            {!q.missing?.length && gaps.map((g) => <li key={g} className="text-ink-600">Replace {g} with the real detail.</li>)}
          </ul>
        </div>
      )}
    </article>
  );
}

function TaskList({ tasks, onToggle, onAdd, onRemove }: { tasks: AppTask[]; onToggle: (id: string, done: boolean) => void; onAdd: (label: string) => void; onRemove: (id: string) => void }) {
  const [text, setText] = useState("");
  return (
    <div>
      {tasks.length === 0 && <p className="text-sm text-ink-600">Nothing listed yet. Add anything the form asks you to upload or prepare.</p>}
      <ul className="space-y-2">
        {tasks.map((t) => (
          <li key={t.id} className="group flex items-start gap-3 rounded-xl border border-ink-100 bg-white p-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#10B981]" checked={t.done} onChange={(e) => onToggle(t.id, e.target.checked)} aria-label={t.label} />
            <div className="min-w-0 flex-1 text-sm">
              <p className={`font-medium ${t.done ? "text-ink-400 line-through" : "text-ink"}`}><span className="mr-1.5" aria-hidden>{TASK_ICON[t.kind]}</span>{t.label}</p>
              {t.detail && <p className="mt-0.5 text-ink-600">{t.detail}</p>}
            </div>
            <button className="text-xs text-ink-300 opacity-0 hover:text-ink group-hover:opacity-100" onClick={() => onRemove(t.id)} aria-label={`Remove ${t.label}`}>✕</button>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onAdd(text.trim()); setText(""); } }}>
        <input className="input !py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add something to have ready, e.g. a letter of support" maxLength={160} />
        <button className="btn-ghost shrink-0 !py-2 text-sm" disabled={!text.trim()}>Add</button>
      </form>
    </div>
  );
}

function VideoHelper({ video, required, busy, ai, onWrite }: { video?: VideoScript; required: boolean; busy: boolean; ai: boolean; onWrite: (seconds: number, brief: string) => void }) {
  const [open, setOpen] = useState(required);
  const [seconds, setSeconds] = useState(video?.seconds ?? 90);
  const [brief, setBrief] = useState(video?.brief ?? "");
  const script = video?.parts.length ? video : null;
  const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

  if (!open)
    return (
      <button className="btn-link mt-5 text-ink-600" onClick={() => setOpen(true)}>Need a pitch video? I&apos;ll write the script</button>
    );

  return (
    <div className="card mt-5 p-4 sm:p-5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-mint-700">Pitch video script</p>
      <p className="mt-1 text-sm text-ink-600">A script you can read on your phone while you record. Speak a little slower than feels natural.</p>
      {busy ? (
        <div className="mt-3"><Thinking lines={["Picking your strongest points…", "Timing it to the second…"]} interval={2500} compact /></div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-[120px_1fr_auto]">
          <label className="text-sm">
            <span className="font-medium">Seconds</span>
            <input className="input mt-1.5 !py-2 text-sm" type="number" min={30} max={300} step={15} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) || 90)} />
          </label>
          <label className="text-sm">
            <span className="font-medium">What it must cover <span className="font-normal text-ink-400">(from the form, optional)</span></span>
            <input className="input mt-1.5 !py-2 text-sm" value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. problem, solution, team on camera, no animations" maxLength={1500} />
          </label>
          <button className="btn-mint self-end" disabled={!ai} onClick={() => onWrite(seconds, brief)} title={ai ? undefined : "Sign in to use this"}>
            {script ? "Write it again" : "Write my script"}
          </button>
        </div>
      )}
      {script && !busy && (
        <div className="mt-4">
          <ol className="space-y-3">
            {script.parts.map((p) => (
              <li key={`${p.from}-${p.to}`} className="grid gap-1 rounded-xl bg-paper p-3 text-sm sm:grid-cols-[72px_1fr]">
                <span className="font-semibold tabular-nums text-mint-700">{p.from}–{p.to}s</span>
                <div>
                  <p className="text-ink">&ldquo;{p.say}&rdquo; <span className="text-xs text-ink-400">({words(p.say)} words)</span></p>
                  <p className="mt-1 text-xs text-ink-400">On screen: {p.show}</p>
                </div>
              </li>
            ))}
          </ol>
          {script.tips.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm text-ink-600">{script.tips.map((t) => <li key={t} className="flex gap-2"><span className="text-mint">→</span>{t}</li>)}</ul>
          )}
          <div className="mt-3">
            <CopyButton text={script.parts.map((p) => `${p.from}-${p.to}s: ${p.say}\n(On screen: ${p.show})`).join("\n\n")} label="Copy script" />
          </div>
        </div>
      )}
    </div>
  );
}
