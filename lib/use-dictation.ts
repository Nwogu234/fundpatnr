"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Speech to text for a text box, using what the browser already has, so it costs nothing.
 *
 * Chrome, Edge, Safari on a Mac and Android: the browser's own speech recognition.
 * iPhone and iPad: Safari's version is unreliable (WebKit bugs 225298 and 321436), so there,
 * and in browsers without the feature, `supported` is false and the box points to the
 * keyboard's or computer's own dictation.
 */

export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export const isIOS = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

export function recognition(): (new () => Recognition) | null {
  if (typeof window === "undefined" || isIOS()) return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Your browser is blocking the microphone. Allow the microphone for this site in your browser's settings, then try again.",
  "audio-capture": "No microphone was found. Connect one and try again, or type your answer.",
  "no-speech": "Nothing was heard. Press the microphone and try again.",
  network: "Speech to text couldn't connect. Check your internet and try again, or type your answer.",
};

/** Only one box listens at a time: starting a second one finishes the first. */
let finishActive: (() => void) | null = null;

/** `onWords` gets each stretch of speech as soon as it is settled. */
export function useDictation(onWords: (words: string) => void) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [problem, setProblem] = useState("");
  const rec = useRef<Recognition | null>(null);
  const stopping = useRef(false);
  const pending = useRef("");
  const words = useRef(onWords);
  useEffect(() => { words.current = onWords; });

  const flush = useCallback(() => {
    const text = pending.current;
    pending.current = "";
    setHeard("");
    if (text) words.current(text);
  }, []);

  /** Finish at once and keep everything heard so far, including words still being worked out. */
  const finish = useCallback(() => {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    if (finishActive === finish) finishActive = null;
    r.abort();
    setListening(false);
    flush();
  }, [flush]);

  useEffect(() => () => {
    rec.current?.abort();
    rec.current = null;
    if (finishActive === finish) finishActive = null;
  }, [finish]);

  /** False when this browser can't listen at all. */
  const start = useCallback((): boolean => {
    const Ctor = recognition();
    if (!Ctor) {
      setSupported(false);
      return false;
    }
    finishActive?.();
    // Android repeats words in continuous mode, so there each sentence is its own short session.
    const continuous = !/Android/.test(navigator.userAgent);
    let heardAnything = false;

    const listen = () => {
      const r = new Ctor();
      r.lang = navigator.language || "en-GB";
      r.continuous = continuous;
      r.interimResults = true;
      let settled = 0;
      let heardNow = false;
      let error = "";
      r.onresult = (e) => {
        if (rec.current !== r) return;
        const parts = Array.from(e.results);
        const join = (from: typeof parts) => from.map((x) => x[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
        if (continuous) {
          let upTo = settled;
          while (upTo < parts.length && parts[upTo].isFinal) upTo++;
          if (upTo > settled) {
            pending.current = join(parts.slice(settled, upTo));
            settled = upTo;
            heardNow = heardAnything = true;
            flush();
          }
        }
        pending.current = join(parts.slice(settled));
        if (pending.current) heardNow = heardAnything = true;
        setHeard(pending.current);
      };
      r.onerror = (e) => { error = e.error; };
      r.onend = () => {
        if (rec.current !== r) return;
        flush();
        // Browsers stop by themselves after a pause. Carry on until the founder presses stop or goes quiet.
        if (!stopping.current && !error && heardNow) return listen();
        rec.current = null;
        if (finishActive === finish) finishActive = null;
        setListening(false);
        if (error === "service-not-allowed" || error === "language-not-supported") return setSupported(false);
        if (error === "network" || !heardAnything) setProblem(PROBLEMS[error || "no-speech"] ?? "Speech to text isn't working in this browser. Type your answer instead.");
      };
      rec.current = r;
      try {
        r.start();
      } catch {
        rec.current = null;
        if (finishActive === finish) finishActive = null;
        setListening(false);
        setProblem("Speech to text isn't working in this browser. Type your answer instead.");
      }
    };

    stopping.current = false;
    pending.current = "";
    setProblem("");
    setHeard("");
    setListening(true);
    finishActive = finish;
    listen();
    return true;
  }, [finish, flush]);

  /** The founder pressed stop: let the browser settle the last words, then finish. */
  const stop = useCallback(() => {
    stopping.current = true;
    rec.current?.stop();
  }, []);

  return { supported, listening, heard, problem, start, stop, finish };
}
