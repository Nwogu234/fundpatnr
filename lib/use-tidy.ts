"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspace } from "./store";
import { sameWords, worthTidying, type Tidied } from "./tidy";

/**
 * Cleans up a text box once the founder has finished with it: they stopped speaking, or moved on.
 * The clean version goes into the box in front of them, with a way back to their own words.
 *
 * Pressing a button that saves the box (a form's submit, or any button marked `data-saves`) waits for
 * the clean version. If the wording changed, the founder sees it and presses again, so nothing is
 * saved in words they haven't seen.
 */

export type TidyNote = { is: "busy" } | ({ is: "done"; before: string; held: boolean } & Tidied) | { is: "limit"; limit: number };
type Outcome = "changed" | "proceed";
type Box = HTMLTextAreaElement | HTMLInputElement;

const WAIT_MS = 12_000;

/** The question the box answers, so "12 clinics" is read as an answer to it. */
function questionOf(el: Box): string {
  const label = el.labels?.[0];
  return (el.getAttribute("aria-label") || label?.firstElementChild?.textContent || label?.textContent || "").trim().slice(0, 400);
}

export function useTidy({ on, box, type, listening, finish }: { on: boolean; box: () => Box | null; type: (el: Box, value: string) => void; listening: boolean; finish: () => void }) {
  const { config, auth, ws } = useWorkspace();
  const active = on && config.ai && auth === "signed_in";
  const [note, setNote] = useState<TidyNote | null>(null);
  const dirty = useRef(false); // the founder changed the words since they were last cleaned
  const declined = useRef(false); // they chose their own words, so leave this box alone
  const own = useRef(false); // the change in progress is ours, not the founder's
  const holding = useRef(false);
  const job = useRef<{ sent: string; stop: AbortController; done: Promise<Outcome> } | null>(null);

  const names = [ws.intake.companyName, ws.profile?.name ?? "", ws.intake.founderName].filter((n, i, all) => n.trim() && all.indexOf(n) === i);
  const now = useRef({ active, box, type, listening, finish, names });
  useEffect(() => { now.current = { active, box, type, listening, finish, names }; });

  const cancel = useCallback(() => {
    job.current?.stop.abort();
    job.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const put = useCallback((el: Box, value: string) => {
    own.current = true;
    now.current.type(el, value);
    own.current = false;
  }, []);

  /** Starts cleaning, or returns the clean-up already running. Null when there's nothing to clean. */
  const start = useCallback((showNow: boolean): Promise<Outcome> | null => {
    const el = now.current.box();
    if (!el || !now.current.active || !dirty.current || declined.current || el.disabled || !worthTidying(el.value)) return null;
    if (showNow) setNote({ is: "busy" });
    if (job.current?.sent === el.value) return job.current.done;
    cancel();
    const sent = el.value;
    const stop = new AbortController();
    // Moving on from a box shows nothing for a moment: a line appearing at once would push the button away from the pointer.
    const show = showNow ? undefined : setTimeout(() => setNote({ is: "busy" }), 400);
    const late = setTimeout(() => stop.abort(), WAIT_MS);
    const run = async (): Promise<Outcome> => {
      const r = await fetch("/api/ai/tidy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: sent, question: questionOf(el), names: now.current.names, ...(el.maxLength > 0 ? { maxLength: el.maxLength } : {}) }),
        signal: stop.signal,
      }).catch(() => null);
      const data = ((await r?.json().catch(() => null)) ?? {}) as { tidied?: Tidied | null; limit?: number };
      clearTimeout(show);
      clearTimeout(late);
      // They typed more, or left the page, while this was running.
      if (job.current?.stop !== stop) return "proceed";
      job.current = null;
      dirty.current = false;
      const t = data.tidied;
      if (data.limit) setNote({ is: "limit", limit: data.limit });
      else if (!t || t.text === sent.trim() || el.value !== sent) setNote(null);
      else {
        put(el, t.text);
        setNote({ is: "done", before: sent, held: false, ...t });
        return sameWords(sent, t.text) ? "proceed" : "changed";
      }
      return "proceed";
    };
    const done = run();
    job.current = { sent, stop, done };
    return done;
  }, [cancel, put]);

  /** The founder typed, or the microphone did it for them. */
  const edited = useCallback(() => {
    if (own.current) return;
    dirty.current = true;
    cancel();
    setNote(null);
  }, [cancel]);

  const left = useCallback(() => { if (!now.current.listening) void start(false); }, [start]);

  // They stopped speaking. If the cursor is in the box they may still be typing, so wait until they leave it.
  const wasListening = useRef(false);
  useEffect(() => {
    if (wasListening.current && !listening && document.activeElement !== now.current.box()) void start(true);
    wasListening.current = listening;
  }, [listening, start]);

  useEffect(() => {
    if (!active) return;
    const hold = (e: Event, again: () => void) => {
      if (now.current.listening) now.current.finish();
      const done = holding.current ? null : start(true);
      if (!done && !holding.current) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!done) return;
      holding.current = true;
      void done.then((outcome) => {
        holding.current = false;
        if (outcome === "changed") setNote((n) => (n?.is === "done" ? { ...n, held: true } : n));
        // After React has put the clean words into the page's own state.
        else setTimeout(again, 0);
      });
    };
    const onClick = (e: Event) => {
      const button = (e.target as Element).closest?.<HTMLButtonElement>("button[data-saves]");
      if (button && !button.disabled) hold(e, () => button.click());
    };
    const onSubmit = (e: Event) => {
      const form = now.current.box()?.form;
      if (form && e.target === form) hold(e, () => form.requestSubmit((e as SubmitEvent).submitter));
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [active, start]);

  /** Puts the founder's own words back and stops cleaning this box. */
  const undo = useCallback(() => {
    const el = now.current.box();
    if (!el || note?.is !== "done") return;
    declined.current = true;
    put(el, note.before);
    setNote(null);
  }, [note, put]);

  return { note, edited, left, undo };
}
