"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { recognition, type Recognition } from "./use-dictation";

/**
 * Speech for the Talk screen: one press takes one request, and it ends when the founder pauses.
 * Text boxes use useDictation instead, which keeps typing until it's stopped. Both share the same
 * check for browsers that can't listen; there, Talk points to the microphone on the phone's keyboard.
 */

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
