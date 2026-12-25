"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useDictation } from "@/lib/use-dictation";

/**
 * Text boxes with a microphone button: press it, speak, and the words are typed in.
 * Use these in place of <textarea> and <input> for anything a founder writes in words.
 * Links, emails and numbers keep the plain <input>, because speech gets those wrong.
 * `wrap` takes the classes that place the box (margins, width); `className` styles the box.
 */
type Extra = { wrap?: string };

export function SpeakArea({ wrap, className = "", ...props }: ComponentProps<"textarea"> & Extra) {
  return (
    <WithMic wrap={wrap} disabled={props.disabled} mic="bottom-2.5 right-3.5">
      <textarea {...props} className={`block ${className} !pr-14`} />
    </WithMic>
  );
}

export function SpeakInput({ wrap, className = "", ...props }: ComponentProps<"input"> & Extra) {
  return (
    <WithMic wrap={wrap} disabled={props.disabled} mic="right-1.5 top-1/2 -translate-y-1/2">
      <input {...props} className={`block ${className} !pr-12`} />
    </WithMic>
  );
}

type Box = HTMLTextAreaElement | HTMLInputElement;

/** Types into the box the way a person would, so its own onChange runs. */
function typeInto(box: Box, value: string) {
  const proto = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(box, value);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Fits spoken words between what's already there: spaces, and a capital at the start of a sentence. */
function fit(before: string, words: string, after: string) {
  const said = !before.trim() || /[.!?]\s*$|\n\s*$/.test(before) ? words.charAt(0).toUpperCase() + words.slice(1) : words;
  return `${before && !/\s$/.test(before) ? " " : ""}${said}${after && !/^[\s.,;:!?)]/.test(after) ? " " : ""}`;
}

function WithMic({ wrap = "", mic, disabled, children }: { wrap?: string; mic: string; disabled?: boolean; children: ReactNode }) {
  const holder = useRef<HTMLSpanElement>(null);
  // Where the founder last clicked or typed. Anything else (a fresh draft, an untouched box) means "add to the end".
  const caret = useRef<{ at: number; value: string } | null>(null);
  const [hint, setHint] = useState("");
  const [full, setFull] = useState(false);
  const box = () => holder.current?.querySelector<Box>("textarea, input") ?? null;

  const { supported, listening, heard, problem, start, stop, finish } = useDictation((words) => {
    const el = box();
    if (!el || el.disabled) return;
    // Drafts mark gaps as "[what goes here]". A box holding only that is waiting for an answer, so the words replace it.
    const now = /^\s*\[[^\]]*\]\s*$/.test(el.value) ? "" : el.value;
    const at = caret.current?.value === now ? caret.current.at : now.length;
    const before = now.slice(0, at);
    const after = now.slice(at);
    const room = el.maxLength >= 0 ? Math.max(0, el.maxLength - now.length) : Infinity;
    const text = fit(before, words, after);
    if (text.length > room) {
      setFull(true);
      finish();
    }
    const added = text.slice(0, room);
    typeInto(el, before + added + after);
    caret.current = { at: at + added.length, value: el.value };
    if (document.activeElement === el) el.setSelectionRange(at + added.length, at + added.length);
    el.scrollTop = after ? el.scrollTop : el.scrollHeight;
  });

  const noteCaret = () => {
    const el = box();
    if (el && document.activeElement === el) caret.current = { at: el.selectionEnd ?? el.value.length, value: el.value };
  };

  // Pressing "Next" or "Save" while still listening keeps the last words, instead of losing them.
  // On click, not on press: finishing removes the "Listening" line, which would move the button from under the pointer.
  useEffect(() => {
    if (!listening) return;
    const away = (e: Event) => {
      const t = e.target as Element;
      if (!holder.current?.contains(t) && t.closest?.("button, a, input, textarea, select")) finish();
    };
    document.addEventListener("click", away, true);
    document.addEventListener("submit", finish, true);
    return () => {
      document.removeEventListener("click", away, true);
      document.removeEventListener("submit", finish, true);
    };
  }, [listening, finish]);

  useEffect(() => { if (disabled) finish(); }, [disabled, finish]);

  // Browsers that can't listen: put the cursor in the box and point to the device's own dictation.
  useEffect(() => {
    if (supported) return;
    setHint(matchMedia("(pointer: coarse)").matches
      ? "Press the microphone on your phone's keyboard, then speak. Your words are typed in this box."
      : "This browser can't turn speech into text. Open FundPatnr in Chrome, Edge or Safari to speak your answer, or type it.");
  }, [supported]);

  function press() {
    setFull(false);
    if (listening) return stop();
    // Focus has to happen inside the press itself, or iPhones won't open the keyboard.
    if (!supported || !start()) box()?.focus();
  }

  const note = listening ? "" : full ? "This box is full, so the last words were left out. Shorten your answer to add more." : !supported ? hint : problem;

  return (
    <span className={`block w-full min-w-0 ${wrap}`}>
      <span ref={holder} className="relative block" onPointerUp={noteCaret} onKeyUp={noteCaret} onKeyDown={(e) => { if (e.key === "Enter" && listening && e.target instanceof HTMLInputElement) finish(); }}>
        {/* The box comes first so a <label> around it still points at the box, not the button. */}
        {children}
        <button
          type="button"
          onClick={press}
          disabled={disabled}
          aria-pressed={listening}
          aria-label={listening ? "Stop listening" : "Speak instead of typing"}
          title={listening ? "Stop listening" : "Speak instead of typing"}
          className={`absolute ${mic} grid h-9 w-9 place-items-center rounded-full transition active:scale-95 disabled:opacity-40 ${listening ? "bg-mint text-white" : "bg-white text-ink-400 hover:bg-ink-50 hover:text-ink"}`}
        >
          {listening && <span className="absolute inset-0 animate-ping rounded-full bg-mint/40 motion-reduce:hidden" />}
          {listening ? (
            <svg viewBox="0 0 24 24" className="relative h-4 w-4" fill="currentColor" aria-hidden><rect x="5" y="5" width="14" height="14" rx="2.5" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          )}
        </button>
      </span>
      {listening && (
        <span className="mt-1.5 block text-xs font-normal leading-relaxed text-ink-600">
          <span className="font-medium text-mint-700">Listening.</span> {heard || "Speak now, and press the green button when you're done."}
        </span>
      )}
      {note && <span role="status" className="mt-1.5 block text-xs font-normal leading-relaxed text-ink-600">{note}</span>}
    </span>
  );
}
