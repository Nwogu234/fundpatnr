"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Speech to text using what the phone already has, so it costs nothing.
 *
 * Android (Chrome, Samsung Internet): the browser's own speech recognition.
 * iPhone and iPad: Safari has the same feature, but it is unreliable in installed apps and,
 * since iOS 27, often in Safari too (WebKit bugs 225298 and 321436). There we use the
 * microphone on the phone's keyboard instead, which works everywhere.
 */

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export const isIOS = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

function recognition(): (new () => Recognition) | null {
  if (typeof window === "undefined" || isIOS()) return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Your browser is blocking the microphone. Allow it in the site settings, or type below.",
  "audio-capture": "I can't find a microphone. Type below instead.",
  "no-speech": "I didn't hear anything. Tap and try again.",
  network: "Speech needs an internet connection. Type below, or try again.",
};

/** `mode` is null until we know what this phone can do. */
export function useSpeech(onSaid: (text: string) => void) {
  const [mode, setMode] = useState<"browser" | "keyboard" | null>(null);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [problem, setProblem] = useState("");
  const rec = useRef<Recognition | null>(null);
  const said = useRef(onSaid);
  useEffect(() => { said.current = onSaid; });

  useEffect(() => {
    setMode(recognition() ? "browser" : "keyboard");
    return () => rec.current?.abort();
  }, []);

  const start = useCallback(() => {
    const Ctor = recognition();
    if (!Ctor || rec.current) return;
    const r = new Ctor();
    r.lang = navigator.language || "en-GB";
    r.continuous = false;
    r.interimResults = true;
    let text = "";
    let failed = false;
    r.onresult = (e) => {
      text = Array.from(e.results, (x) => x[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
      setHeard(text);
    };
    r.onerror = (e) => {
      if (e.error === "aborted") { failed = true; return; }
      // Some in-app browsers offer the feature but refuse to run it.
      if (e.error === "service-not-allowed" || e.error === "language-not-supported") setMode("keyboard");
      failed = true;
      setProblem(PROBLEMS[e.error] ?? "Speech isn't working in this browser. Type below instead.");
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
      setHeard("");
      if (failed) return;
      if (text) said.current(text);
      else setProblem(PROBLEMS["no-speech"]);
    };
    setProblem("");
    setHeard("");
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      rec.current = null;
      setMode("keyboard");
    }
  }, []);

  /** Finish now and use what was heard. */
  const stop = useCallback(() => rec.current?.stop(), []);

  return { mode, listening, heard, problem, start, stop, clearProblem: useCallback(() => setProblem(""), []) };
}
