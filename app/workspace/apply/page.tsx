"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Thinking, usePartner } from "@/components/partner";
import { ResearchStrip } from "@/components/research";
import { WhyYouStrip } from "@/components/why-you";
import { CopyButton, EmptyState, HowItWorks, Loading, PageHeader } from "@/components/ui";
import { SpeakArea, SpeakInput } from "@/components/SpeakField";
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
  interview: { label: "They want an interview", next: "Read your answers again before the interview, because most questions will be about them. Have your sales numbers and your budget in front of you." },
  won: { label: "I got the money", next: "Read the offer letter before you spend anything. Many grants only cover costs from an agreed start date, and pay you back after you've spent." },
  no: { label: "They said no", next: "Ask the funder why. Then use the answers on this page again for your next grant application." },
};

const TASK_ICON: Record<TaskKind, string> = { document: "📄", video: "🎥", eligibility: "✔︎", deadline: "📅", account: "🔑", other: "•" };

export default function ApplyPage() {
  const { ws, update, ready, isPro, openUpgrade, applicationsElsewhere } = useWorkspace();
  const { say } = usePartner();
  const [openId, setOpenId] = useState<string | null>(null);
  // The application just started: its questions are read and answered without another tap.
  const [freshId, setFreshId] = useState<string | null>(null);
  const handled = useRef(false);
  const apps = ws.applications ?? [];

  // One allowance for the whole account, so applications for their other businesses count too.
  const used = countedApplications(apps, isPro ? "pro" : "free") + applicationsElsewhere;
  const canStartAnother = used < (isPro ? PRO_APPLICATIONS_A_MONTH : FREE_APPLICATION_LIMIT);

  const saved = splitOutreach(ws).forms.filter((o) => !apps.some((a) => a.targetId && a.targetId === o.targetId));

  const start = (init: Partial<Application>) => {
    if (!canStartAnother) {
      if (isPro) say(`Pro covers ${PRO_APPLICATIONS_A_MONTH} new applications every 30 days, and you've started ${PRO_APPLICATIONS_A_MONTH}. You can keep working on those. You can start another one 30 days after you started the oldest.`);
      else openUpgrade(`The free plan covers ${FREE_APPLICATION_LIMIT} grant application. Upgrade to Pro to start up to ${PRO_APPLICATIONS_A_MONTH} a month.`);
      return;
    }
    const a = newApplication(init);
    update((w) => ({ ...w, applications: [a, ...(w.applications ?? [])] }));
    setFreshId(a.id);
    setOpenId(a.id);
  };

  // Opened from a Funding matches card (?target=) or a link to one application (?id=).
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
        title="Set up your profile to start a grant application"
        body="It takes a couple of minutes. I use your profile to write the answers on a grant form for you."
        action={<Link href="/workspace" className="btn-primary">Set up your profile</Link>}
      />
    );

  const open = apps.find((a) => a.id === openId);
  if (open) return <ApplicationView key={open.id} app={open} fresh={freshId === open.id} onBack={() => setOpenId(null)} />;

  return (
    <div>
      <PageHeader
        eyebrow="Apply"
        title="Apply for grants and programmes"
      >
        Grants, accelerators (short training programmes that often come with money) and prizes all ask you to fill in a form. I write the answers to that form, and you submit them on the funder&apos;s own website. To send a message to an investor instead, use <Link href="/workspace/outreach" className="underline underline-offset-2">Outreach</Link>.
      </PageHeader>
      <HowItWorks
        open={!apps.some((a) => a.questions.length > 0)}
        steps={[
          { title: "Pick a grant", body: "Choose a grant from your funding matches, or type its name and add a link to its page. I read the form's questions from that page. If I can't read them, you paste them in." },
          { title: "I write the answers", body: "I write each answer from your profile and keep it inside the word limit. I show you which details are missing, and which documents or videos the funder wants." },
          { title: "You submit the form", body: "I show you one answer at a time to copy into the form on the funder's website. You press submit there, because the form needs your login and your promise that the answers are true." },
        ]}
        expect="At the end, you have sent a complete application to the funder. The funder emails you, often weeks later, to say no, invite you to an interview or offer you the money. Tell me what they said on this page and I'll tell you what to do next."
      />
      <StartCard targets={ws.targets.filter((t) => isApplication(t) && !saved.some((o) => o.targetId === t.id))} apps={apps} onStart={start} locked={!canStartAnother} isPro={isPro} used={used} elsewhere={applicationsElsewhere} />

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
                        ? `${p.done} of ${p.questions} answers ready · ${p.tasksDone} of ${p.tasks} documents and tasks ready`
                        : "The form's questions aren't added yet"}
                    {days !== null && a.status !== "submitted" && <> · {days >= 0 ? `closes in ${days} day${days === 1 ? "" : "s"}` : "deadline passed"}</>}
                  </p>
                </button>
                <span className={`chip ${a.status === "submitted" ? "bg-mint text-white" : "bg-ink-50 text-ink-600"}`}>{a.outcome ? OUTCOME[a.outcome].label : a.status === "submitted" ? "Submitted" : a.status === "drafted" ? "Answers written" : "Started"}</span>
                <button className="btn-ghost !py-1.5 text-xs" onClick={() => setOpenId(a.id)}>Open application</button>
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
      <h2 className="font-display text-lg font-semibold">Grants you saved</h2>
      {items.map((o) => {
        const sent = o.status === "Sent / Applied" || o.status === "Reply / Meeting";
        return (
          <div key={o.id} className="card p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-semibold">{o.targetName}</p>
                <p className="text-sm text-ink-400">{o.status === "Reply / Meeting" ? "They replied" : sent ? "Submitted" : "Not started yet"}{o.targetOrg && ` · ${o.targetOrg}`}</p>
              </div>
              {!sent && <button className="btn-primary !py-2 text-[13px]" onClick={() => onStart(o)}>{locked ? "Start another application" : "Start application"}</button>}
            </div>
            {o.reply?.summary && <p className="mt-2 text-sm text-ink-600">{o.reply.summary} {o.reply.nextStep}</p>}
            <EarlierDraft item={o} />
            <button className="mt-2 text-xs text-ink-400 underline underline-offset-2 hover:text-ink" onClick={() => onRemove(o)}>Remove this grant</button>
          </div>
        );
      })}
    </div>
  );
}

function EarlierDraft({ item }: { item: OutreachItem }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-medium text-ink-600 hover:text-ink">See your earlier draft</summary>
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

function StartCard({ targets, apps, onStart, locked, isPro, used, elsewhere }: { targets: Target[]; apps: Application[]; onStart: (a: Partial<Application>) => void; locked: boolean; isPro: boolean; used: number; elsewhere: number }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const fresh = targets.filter((t) => !apps.some((a) => a.targetId === t.id));
  return (
    <div className="card p-5 sm:p-6">
      <h2 className="font-display text-xl font-semibold">Start a grant application</h2>
      <p className="mt-1 text-sm text-ink-400">
        {isPro
          ? `Pro covers ${PRO_APPLICATIONS_A_MONTH} new applications every 30 days. You've started ${used}${elsewhere ? `, ${elsewhere} of them for your other businesses` : ""}.`
          : `The free plan covers ${FREE_APPLICATION_LIMIT} application. Pro covers up to ${PRO_APPLICATIONS_A_MONTH} a month.`}
      </p>
      {fresh.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-medium">Grants in your funding matches</p>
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
          <span className="font-medium">{fresh.length ? "Or type the name of another grant" : "Grant or programme name"}</span>
          <SpeakInput className="input" wrap="mt-1.5" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Start-Up Chile" maxLength={200} />
        </label>
        <label className="text-sm">
          <span className="font-medium">Link to its page <span className="font-normal text-ink-400">(optional)</span></span>
          <input className="input mt-1.5" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" maxLength={1000} />
        </label>
        <button className="btn-primary self-end" disabled={!name.trim()}>
          {locked ? (isPro ? "Monthly limit reached" : "Upgrade to start another") : "Start application"}
        </button>
      </form>
    </div>
  );
}

/* ---------- One application ---------- */

type Stage = "questions" | "answers" | "ready" | "form";

/** Where to pick up: the first thing that still needs doing. */
function stageFor(a: Application): Stage {
  if (a.status === "submitted") return "form";
  if (!a.questions.length) return "questions";
  return a.questions.every((q) => q.done) ? (a.tasks.every((t) => t.done) ? "form" : "ready") : "answers";
}

function ApplicationView({ app, fresh, onBack }: { app: Application; fresh: boolean; onBack: () => void }) {
  const { ws, update, config, openUpgrade } = useWorkspace();
  const { say, celebrate } = usePartner();
  const ai = config.ai;
  const [stage, setStage] = useState<Stage>(() => stageFor(app));
  const [busy, setBusy] = useState<null | "read" | "draft" | "video">(null);
  const [drafted, setDrafted] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [improving, setImproving] = useState<string | null>(null);
  const submitBtn = useRef<HTMLButtonElement>(null);

  const company = ws.intake.companyName || ws.profile?.name || "your company";
  const patch = (fn: (a: Application) => Application) =>
    update((w) => ({ ...w, applications: (w.applications ?? []).map((x) => (x.id === app.id ? { ...fn(x), updatedAt: new Date().toISOString() } : x)) }));
  const setQ = (id: string, p: Partial<AppQuestion>) => patch((a) => ({ ...a, questions: a.questions.map((q) => (q.id === id ? { ...q, ...p, ...("answer" in p ? { pasted: false } : {}) } : q)) }));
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
        say(typeof data.error === "string" ? data.error : "I couldn't finish that. Your work is saved. Try again in a minute.");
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
      if (!rows.length) return say("I couldn't find any questions in the text you pasted. Put each question on its own line.");
      const questions = toQuestions(rows);
      patch((a) => ({ ...a, questions, source: "pasted", tasks: a.tasks.length ? a.tasks : finalTasks(a) }));
      setPasteOpen(false);
      setStage("answers");
      return void draftAll(false, questions);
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
      say("That page describes the grant but doesn't show the form's questions. Paste the questions here, or start with the questions most grants ask.");
      return;
    }
    const questions: AppQuestion[] = f.questions.map((q) => ({ ...q, id: rid(), answer: "", done: false }));
    patch((a) => {
      const next: Application = {
        ...a,
        programme: a.programme || f.programme,
        funder: a.funder || f.funder,
        about: f.about || a.about,
        deadline: f.deadline ?? a.deadline,
        deadlineNote: f.deadlineNote ?? a.deadlineNote,
        source,
        questions,
        eligibility: f.eligibility,
        tasks: f.tasks.map((t) => ({ ...t, id: rid(), done: false })),
        ...(f.video ? { video: { seconds: f.video.seconds, brief: f.video.brief, parts: [], tips: [], by: "rules" as const, createdAt: "" } } : {}),
      };
      return { ...next, tasks: [...next.tasks, ...finalTasks(next)] };
    });
    setPasteOpen(false);
    say(`Found ${f.questions.length} question${f.questions.length === 1 ? "" : "s"}${f.tasks.length ? ` and ${f.tasks.length} document${f.tasks.length === 1 ? "" : "s"} or task${f.tasks.length === 1 ? "" : "s"} to prepare` : ""}. I'm writing your answers now.`);
    setStage("answers");
    await draftAll(false, questions, { programme: app.programme || f.programme, funder: app.funder || f.funder, about: f.about || app.about });
  }

  function useStandard() {
    const questions = toQuestions(STANDARD_QUESTIONS);
    patch((a) => ({ ...a, source: "standard", questions, tasks: a.tasks.length ? a.tasks : finalTasks(a) }));
    setStage("answers");
    void draftAll(false, questions);
  }

  /* Step 3: drafting, in small batches so each one finishes quickly */
  async function draftAll(redo = false, questions = app.questions, grant: Partial<Application> = {}) {
    const todo = questions.filter((q) => q.kind !== "you" && (redo || !q.answer.trim()));
    if (!todo.length) return;
    if (!ai) {
      patch((a) => ({ ...a, status: "drafted", questions: a.questions.map((q) => (todo.some((t) => t.id === q.id) ? { ...q, answer: fallbackAnswer(q, ws.intake, ws.profile), by: "rules" } : q)) }));
      return;
    }
    setBusy("draft");
    setDrafted(0);
    const ctx = contextOf(ws, { ...app, ...grant });
    const earlier: { question: string; answer: string }[] = questions.filter((q) => q.answer.trim() && !todo.includes(q)).map((q) => ({ question: q.question, answer: q.answer }));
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
          return d ? { ...q, answer: d.answer, note: d.note || undefined, missing: d.missing, by: "ai", done: false, pasted: false } : q;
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
      celebrate("I've written your answers. Now read each one and fill in the missing details.");
    }
  }

  async function improve(q: AppQuestion, instruction: string) {
    setImproving(q.id);
    const data = await call({ kind: "improve", ...contextOf(ws, app), question: q, instruction });
    setImproving(null);
    if (data && typeof data.answer === "string") setQ(q.id, { answer: data.answer, by: "ai", done: false });
  }

  async function writeVideo(seconds: number, brief: string) {
    if (!ai) return say("Sign in to get a video script.");
    setBusy("video");
    const data = await call({ kind: "video", ...contextOf(ws, app), seconds, brief });
    setBusy(null);
    if (data?.video) patch((a) => ({ ...a, video: data.video as VideoScript }));
  }

  function heardBack(k: ApplicationOutcome) {
    patch((a) => ({ ...a, outcome: a.outcome === k ? undefined : k }));
    if (k !== "no" && app.outcome !== k) celebrate(k === "won" ? `You got the money from ${app.programme || "the funder"} for ${company}. Congratulations.` : `${app.funder || app.programme || "The funder"} wants to interview you. Read your answers again before you go.`, null, true);
  }

  function submitted() {
    const now = new Date().toISOString();
    update((w) => ({
      ...w,
      applications: (w.applications ?? []).map((x) => (x.id === app.id ? { ...x, status: "submitted", submittedAt: now, updatedAt: now } : x)),
      outreach: app.targetId ? w.outreach.map((o) => (o.targetId === app.targetId && o.status !== "Reply / Meeting" ? { ...o, status: "Sent / Applied", updatedAt: now } : o)) : w.outreach,
    }));
    celebrate(`Application to ${app.programme || "the funder"} marked as submitted. When they reply, tell me on this page.`, submitBtn.current, true);
  }

  // Started a moment ago with a link: read the form straight away.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!fresh || !ai || autoRan.current || !app.url || app.questions.length) return;
    autoRan.current = true;
    void readForm("page");
  }, [fresh, ai]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (to: Stage) => {
    setStage(to);
    window.scrollTo({ top: 0 });
  };
  const earlier = app.targetId ? splitOutreach(ws).forms.find((o) => o.targetId === app.targetId) : undefined;
  const p = progressOf(app);
  const days = daysUntil(app.deadline);
  const gapsLeft = app.questions.reduce((n, q) => n + bracketsIn(q.answer).length, 0);
  const sections = app.questions.reduce<string[]>((xs, q) => (xs.includes(q.section) ? xs : [...xs, q.section]), []);
  // While drafting, only answers that have arrived show, so nothing typed gets written over.
  const shown = busy === "draft" ? app.questions.filter((q) => q.answer.trim()) : app.questions;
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

  const eligibility = app.eligibility.length > 0 && app.status !== "submitted" && (
    <div className="mb-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">This grant's rules: check you meet all of them before you apply</p>
      <ul className="mt-2 space-y-1">{app.eligibility.map((e) => <li key={e} className="flex gap-2"><span>•</span>{e}</li>)}</ul>
    </div>
  );

  return (
    <div>
      <button className="btn-link mb-4 text-ink-600" onClick={onBack}>← All applications</button>
      <PageHeader eyebrow="Apply" title={app.programme || "Your application"}>
        <p>
          These answers are for <strong className="font-semibold text-ink">{company}</strong>.{" "}
          <Link href="/workspace/profile" className="underline underline-offset-2">Update your profile</Link> if anything about your business is wrong, because I write the answers from it.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {app.funder && <span className="chip bg-ink-50 text-ink-600">{app.funder}</span>}
          {days !== null && (
            <span className={`chip ${days < 0 ? "bg-ink-50 text-ink-400" : days <= 7 ? "bg-amber-50 text-amber-800" : "bg-mint-50 text-mint-700"}`}>
              {days < 0 ? "Deadline passed" : `Closes in ${days} day${days === 1 ? "" : "s"} (${new Date(app.deadline!).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})`}
            </span>
          )}
          {app.deadlineNote && <span className="chip bg-ink-50 text-ink-600">{app.deadlineNote}</span>}
        </div>
      </PageHeader>

      {app.questions.length > 0 && (
        <StageNav
          stage={stage}
          onGo={go}
          stages={[
            { id: "questions", label: "Grant details", done: true },
            { id: "answers", label: "Your answers", done: p.done === p.questions, count: `${p.done}/${p.questions}` },
            { id: "ready", label: "Documents and tasks", done: p.tasksDone === p.tasks, count: p.tasks ? `${p.tasksDone}/${p.tasks}` : undefined },
            { id: "form", label: "Fill in the form", done: app.status === "submitted" },
          ]}
        />
      )}

      {app.programme.trim().length > 2 && app.status !== "submitted" && (stage === "questions" || stage === "answers") && <ResearchStrip researchKey={applicationKey(app)} form />}
      {stage === "answers" && <WhyYouStrip use="every answer about you and your team" />}

      {stage === "questions" && (
      <>
      <Block title="Grant details">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            <span className="font-medium">Name</span>
            <SpeakInput className="input text-sm" wrap="mt-1.5" value={app.programme} maxLength={200} onChange={(e) => patch((a) => ({ ...a, programme: e.target.value }))} />
          </label>
          <label className="text-sm">
            <span className="font-medium">Who runs the grant</span>
            <SpeakInput className="input text-sm" wrap="mt-1.5" value={app.funder} maxLength={200} onChange={(e) => patch((a) => ({ ...a, funder: e.target.value }))} placeholder="e.g. CORFO" />
          </label>
          <label className="text-sm">
            <span className="font-medium">Link to its page</span>
            <input className="input mt-1.5 text-sm" value={app.url} maxLength={1000} onChange={(e) => patch((a) => ({ ...a, url: e.target.value }))} placeholder="https://" inputMode="url" />
          </label>
        </div>
        {earlier && <EarlierDraft item={earlier} />}
      </Block>

      <Block title="The form's questions">
        {busy === "read" ? (
          <Thinking lines={["Reading the grant's page…", "Finding each question and its limit…", "Listing the documents you'll need…"]} interval={2500} compact />
        ) : app.questions.length === 0 ? (
          <div>
            <p className="text-sm text-ink-600">I need the questions from the grant&apos;s form before I can write your answers. Choose how to add them. You can change this later.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {ai && (
                <ChoiceCard title="Read the questions from the link" body={app.url ? "I'll open the grant's page and pull out the questions." : "Add the link to the grant's page above first."} disabled={!app.url} onClick={() => readForm("page")} />
              )}
              <ChoiceCard title="Paste the questions" body="Copy them from the form (or its PDF) and paste them here. Works for forms behind a login." onClick={() => setPasteOpen(true)} />
              <ChoiceCard title="I don't have the form yet" body="Start with the questions most grants ask. When you have the form, replace them with its real questions." onClick={useStandard} />
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-600">
            {app.questions.length} question{app.questions.length === 1 ? "" : "s"}
            {app.source === "page" ? " read from the grant's page" : app.source === "pasted" ? " from the form you pasted" : " most grants ask"}.{" "}
            <button className="underline underline-offset-2" onClick={() => setPasteOpen((x) => !x)}>Paste the form&apos;s own questions</button>
            {app.url && ai && <> · <button className="underline underline-offset-2" onClick={() => confirm("Read the questions again from the link? Your current answers will be replaced.") && readForm("page")}>Read the link again</button></>}
          </p>
        )}
        {pasteOpen && busy !== "read" && (
          <div className="mt-4">
            <SpeakArea
              tidy={false}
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
      </Block>
      {app.questions.length > 0 && <NextButton onClick={() => go("answers")}>Next: your answers</NextButton>}
      </>
      )}

      {stage === "answers" && app.questions.length > 0 && (
        <Block title="Your answers">
          {eligibility}
          {busy === "draft" ? (
            <div>
              <Thinking lines={["Reading your profile and story…", "Matching it to each question…", "Keeping inside every limit…", "Checking every number came from you…"]} interval={4000} compact />
              <p className="mt-2 text-sm text-ink-400">Drafted {drafted} of {app.questions.filter((q) => q.kind !== "you").length}. This takes about a minute for every 8 questions.</p>
            </div>
          ) : toDraft > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn-mint" onClick={() => draftAll(false)}>Write {toDraft === app.questions.filter((q) => q.kind !== "you").length ? "all my answers" : `the last ${toDraft === 1 ? "answer" : `${toDraft} answers`}`}</button>
              <p className="text-sm text-ink-400">{ai ? "I write from your profile and story, and put [square brackets] where a detail is missing." : "Sign in and I'll write full answers. Without signing in, you get a short outline for each one."}</p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-ink-600">
                {gapsLeft ? <>Fill in the <strong className="font-semibold">{gapsLeft} missing detail{gapsLeft > 1 ? "s" : ""}</strong> shown in [square brackets], then mark each answer as ready.</> : p.done === p.questions ? "All your answers are ready. Next, check the documents and tasks." : "Read each answer, then mark it as ready."}
              </span>
              <button className="btn-link text-ink-600" onClick={() => confirm("Write every answer again? Your edits will be replaced.") && draftAll(true)}>Write all the answers again</button>
            </div>
          )}

          <div className="mt-5 space-y-8">
            {sections.filter((s) => shown.some((q) => q.section === s)).map((s) => (
              <div key={s}>
                {sections.length > 1 && <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-mint-700">{s}</h3>}
                <div className="space-y-4">
                  {shown.filter((q) => q.section === s).map((q) => (
                    <QuestionCard key={q.id} q={q} ai={ai} improving={improving === q.id} onChange={(p) => setQ(q.id, p)} onImprove={(ins) => improve(q, ins)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          {busy !== "draft" && <NextButton onClick={() => go("ready")}>Next: documents and tasks</NextButton>}
        </Block>
      )}

      {stage === "ready" && app.questions.length > 0 && (
        <Block title="Documents and tasks for this grant">
          <TaskList tasks={app.tasks} onToggle={(id, done) => setTask(id, { done })} onAdd={(label) => patch((a) => ({ ...a, tasks: [...a.tasks, { id: rid(), kind: "other", label, detail: "", done: false }] }))} onRemove={(id) => patch((a) => ({ ...a, tasks: a.tasks.filter((t) => t.id !== id) }))} />
          <VideoHelper video={app.video} required={hasVideo} busy={busy === "video"} ai={ai} onWrite={writeVideo} />
          <NextButton onClick={() => go("form")}>Next: fill in the form</NextButton>
        </Block>
      )}

      {stage === "form" && app.questions.length > 0 && (
        <Block title={app.status === "submitted" ? "Application submitted" : "Fill in the funder's form"}>
          {app.status === "submitted" ? (
            <>
            <p className="text-sm text-mint-700">
              Submitted {app.submittedAt ? new Date(app.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : ""}. Most funders take a few weeks to reply. You can use these answers again for your next grant.
            </p>
            <p className="mt-4 text-sm font-medium">What did the funder say? Choose one when you hear from them.</p>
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
              <p className="max-w-2xl text-sm text-ink-600">
                Open the funder&apos;s form next to this page and sign in there. Copy each answer below into the form, one at a time. If you stop, you can come back later and carry on from the same question.
              </p>
              {(gapsLeft > 0 || toDraft > 0) && (
                <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  {[gapsLeft > 0 && `${gapsLeft} missing detail${gapsLeft > 1 ? "s" : ""} to fill in`, toDraft > 0 && `${toDraft} empty answer${toDraft > 1 ? "s" : ""}`].filter(Boolean).join(" and ")}. Funders often reject forms with missing answers.{" "}
                  <button className="font-medium underline underline-offset-2" onClick={() => go("answers")}>Go back and finish your answers</button>
                </p>
              )}
              {app.url && <a href={app.url} target="_blank" rel="noopener noreferrer" className="btn-primary mt-4">Open the funder&apos;s page ↗</a>}
              <FormFiller questions={app.questions} onPasted={(id, pasted) => setQ(id, { pasted })} onEdit={() => go("answers")} />
            </>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {app.url && app.status === "submitted" && <a href={app.url} target="_blank" rel="noopener noreferrer" className="btn-ghost">Open the funder&apos;s page ↗</a>}
            <CopyButton text={applicationText(app, company)} label="Copy all answers" className="btn-ghost" />
            <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={download}>Download answers as a text file</button>
            {app.status !== "submitted" && <button ref={submitBtn} className={app.questions.every((q) => q.pasted) ? "btn-primary" : "btn-ghost"} onClick={submitted}>I&apos;ve submitted the form</button>}
          </div>
        </Block>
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

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="font-display text-2xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function NextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <div className="mt-8"><button className="btn-primary" onClick={onClick}>{children} →</button></div>;
}

/** The four parts of an application. Any one can be opened at any time. */
function StageNav({ stage, stages, onGo }: { stage: Stage; stages: { id: Stage; label: string; done: boolean; count?: string }[]; onGo: (s: Stage) => void }) {
  return (
    <nav className="mb-8 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Parts of this application">
      {stages.map((x, k) => {
        const on = x.id === stage;
        return (
          <button key={x.id} aria-current={on ? "step" : undefined} onClick={() => onGo(x.id)} className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${on ? "border-ink bg-white font-medium text-ink" : "border-ink-100 bg-white/60 text-ink-600 hover:border-ink-300"}`}>
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${x.done ? "bg-mint text-white" : "bg-ink-50 text-ink-600"}`}>{x.done ? "✓" : k + 1}</span>
            <span className="min-w-0 leading-tight">{x.label}{x.count && !x.done && <span className="block text-xs font-normal text-ink-400">{x.count}</span>}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** One answer at a time, to copy into the funder's form in another tab. Remembers where the founder got to. */
function FormFiller({ questions, onPasted, onEdit }: { questions: AppQuestion[]; onPasted: (id: string, pasted: boolean) => void; onEdit: () => void }) {
  const [at, setAt] = useState(() => {
    const first = questions.findIndex((q) => !q.pasted);
    return first === -1 ? questions.length : first;
  });
  const total = questions.length;
  const done = questions.filter((q) => q.pasted).length;
  const q = questions[at];

  const next = () => {
    onPasted(q.id, true);
    setAt(at + 1);
  };

  return (
    <div className="card mt-5 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-medium">{q ? `Question ${at + 1} of ${total}` : "You've reached the end of the form"}</span>
        <span className="text-ink-400">{done} of {total} answers copied</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-50" aria-hidden>
        <div className="h-full rounded-full bg-mint transition-all duration-300" style={{ width: `${(done / total) * 100}%` }} />
      </div>

      {q ? (
        <div key={q.id} className="anim-rise-sm">
          {q.section && <p className="mt-5 text-xs text-ink-400">{q.section}</p>}
          <p className="mt-1 font-display text-lg font-semibold leading-snug">{q.question}</p>
          {q.kind === "you" ? (
            <p className="mt-3 rounded-xl bg-paper p-4 text-[15px] text-ink-600">Answer this question on the form yourself{q.note ? `. You'll need: ${q.note}` : "."}</p>
          ) : q.answer.trim() ? (
            <>
              {q.kind === "choice" && <p className="mt-3 text-sm text-ink-400">Pick this option:</p>}
              <p className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl bg-paper p-4 text-[15px] leading-relaxed">{q.answer}</p>
              {bracketsIn(q.answer).length > 0 && <p className="mt-2 text-sm font-medium text-amber-800">This answer still has a missing detail in [square brackets]. <button className="underline underline-offset-2" onClick={onEdit}>Fill in the detail</button></p>}
            </>
          ) : (
            <p className="mt-3 rounded-xl bg-amber-50 p-4 text-[15px] text-amber-900">You haven&apos;t written this answer yet. <button className="font-medium underline underline-offset-2" onClick={onEdit}>Write the answer</button></p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {q.kind !== "you" && q.kind !== "choice" && q.answer.trim() && <CopyButton text={q.answer} label="Copy answer" className="btn-mint" />}
            <button className="btn-primary !px-4 !py-1.5 text-xs" onClick={next}>I&apos;ve put this in the form. Next question →</button>
            {at > 0 && <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setAt(at - 1)}>Previous question</button>}
            <button className="btn-link px-2 text-xs text-ink-600" onClick={() => setAt(at + 1)}>Skip this question</button>
          </div>
        </div>
      ) : (
        <div className="mt-5 text-[15px] text-ink-600">
          <p>{done === total ? "All your answers are in the form. Now upload any documents it asks for, read it through and submit it on the funder's website. Then press \"I've submitted the form\" below." : `You skipped ${total - done} question${total - done === 1 ? "" : "s"}.`}</p>
          <button className="btn-ghost mt-3 !px-3 !py-1.5 text-xs" onClick={() => setAt(Math.max(0, done === total ? 0 : questions.findIndex((x) => !x.pasted)))}>{done === total ? "Go through the answers again" : "Go to the first question you skipped"}</button>
        </div>
      )}
    </div>
  );
}

/** Type the real detail once and it replaces the bracket in the answer. */
function GapField({ gap, onFill }: { gap: string; onFill: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onFill(text.trim()); }}>
      <SpeakInput tidy className="input min-w-0 !py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={gap.slice(1, -1)} aria-label={gap.slice(1, -1)} maxLength={600} />
      <button className="btn-ghost shrink-0 !py-2 text-[13px]" disabled={!text.trim()}>Add to answer</button>
    </form>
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
  const gaps = [...new Set(bracketsIn(q.answer))];

  if (q.done)
    return (
      <article className="card flex items-center gap-3 border-mint/40 p-4">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-mint text-xs font-semibold text-white" aria-hidden>✓</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{q.question}</p>
          {q.answer && <p className="truncate text-sm text-ink-400">{q.answer}</p>}
        </div>
        <button className="btn-ghost shrink-0 !px-3 !py-1.5 text-xs" onClick={() => onChange({ done: false })}>Edit</button>
      </article>
    );

  return (
    <article className={`card p-4 sm:p-5`}>
      <p className="font-medium leading-snug">{q.question}</p>
      {q.hint && <p className="mt-1 text-xs text-ink-400">{q.hint}</p>}

      {q.kind === "you" ? (
        <p className="mt-3 rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-600">
          Answer this question on the form yourself{q.note ? `: ${q.note}` : "."}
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
          <SpeakArea
            className={`input text-sm leading-relaxed ${q.kind === "short" ? "min-h-[56px]" : "min-h-[160px]"}`}
            wrap="mt-3"
            value={q.answer}
            disabled={improving}
            onChange={(e) => onChange({ answer: e.target.value, by: "founder" })}
            placeholder={q.kind === "short" ? "A few words" : "Your answer"}
            aria-label={q.question}
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={over ? "font-semibold text-red-600" : "text-ink-400"}>
              {n}{q.limit ? ` / ${q.limit.n}` : ""} {q.limit?.unit === "chars" ? "characters" : "words"}{over ? ": too long, make it shorter" : ""}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {ai && q.answer.trim() && <button className="btn-link text-xs text-ink-600" onClick={() => setAsking((x) => !x)} disabled={improving}>{improving ? "Rewriting…" : "Change this answer"}</button>}
              {q.answer.trim() && <CopyButton text={q.answer} />}
            </div>
          </div>
          {asking && !improving && (
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); onImprove(ins); setAsking(false); setIns(""); }}>
              <SpeakInput className="input !py-2 text-sm" value={ins} onChange={(e) => setIns(e.target.value)} placeholder="Say what to change. For example: make it shorter" maxLength={300} />
              <button className="btn-primary shrink-0 !py-2 text-sm">Rewrite answer</button>
            </form>
          )}
          {q.note && q.kind !== "write" && <p className="mt-2 text-xs text-ink-400">{q.note}</p>}
        </>
      )}

      {(q.missing?.length || gaps.length > 0) && (
        <div className="mt-3 rounded-xl bg-mint-50 p-3 text-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-mint-700">What would make this answer stronger</p>
          <ul className="mt-1.5 space-y-2">
            {(q.missing ?? []).map((m) => (
              <li key={m.what}>
                <span className="font-medium text-ink">{m.what}.</span> <span className="text-ink-600">{m.how}</span>
              </li>
            ))}
          </ul>
          {gaps.length > 0 && q.kind !== "choice" && (
            <div className="mt-3">
              <p className="text-ink-600">This answer is missing a detail. Type it here and I&apos;ll add it to the answer:</p>
              {gaps.map((g) => <GapField key={g} gap={g} onFill={(text) => onChange({ answer: q.answer.split(g).join(text), by: "founder" })} />)}
            </div>
          )}
        </div>
      )}
      <button className="btn-ghost mt-4 !py-2 text-[13px]" disabled={gaps.length > 0 || over || (q.kind !== "you" && !q.answer.trim())} onClick={() => onChange({ done: true })}>
        {q.kind === "you" ? "I'll answer this on the form myself" : "Mark this answer as ready"}
      </button>
    </article>
  );
}

function TaskList({ tasks, onToggle, onAdd, onRemove }: { tasks: AppTask[]; onToggle: (id: string, done: boolean) => void; onAdd: (label: string) => void; onRemove: (id: string) => void }) {
  const [text, setText] = useState("");
  return (
    <div>
      {tasks.length === 0 && <p className="text-sm text-ink-600">No documents or tasks listed yet. Add anything the form asks you to upload or prepare.</p>}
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
        <SpeakInput className="input !py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: a letter of support" maxLength={160} />
        <button className="btn-ghost shrink-0 !py-2 text-sm" disabled={!text.trim()}>Add to list</button>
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
      <button className="btn-link mt-5 text-ink-600" onClick={() => setOpen(true)}>Write a script for a pitch video</button>
    );

  return (
    <div className="card mt-5 p-4 sm:p-5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-mint-700">Pitch video script</p>
      <p className="mt-1 text-sm text-ink-600">A script you can read on your phone while you record. Speak slowly.</p>
      {busy ? (
        <div className="mt-3"><Thinking lines={["Picking your strongest points…", "Timing it to the second…"]} interval={2500} compact /></div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-[120px_1fr_auto]">
          <label className="text-sm">
            <span className="font-medium">Seconds</span>
            <input className="input mt-1.5 !py-2 text-sm" type="number" min={30} max={300} step={15} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) || 90)} />
          </label>
          <label className="text-sm">
            <span className="font-medium">What the video must cover <span className="font-normal text-ink-400">(from the form, optional)</span></span>
            <SpeakInput className="input !py-2 text-sm" wrap="mt-1.5" value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. problem, solution, team on camera, no animations" maxLength={1500} />
          </label>
          <button className="btn-mint self-end" disabled={!ai} onClick={() => onWrite(seconds, brief)} title={ai ? undefined : "Sign in to use this"}>
            {script ? "Write the script again" : "Write my video script"}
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
