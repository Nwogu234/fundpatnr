"use client";

import { useCallback, useEffect, useState } from "react";
import { cleanAnswer, cleanDraft, MAX_ITEMS, rulesAnswer, type BackAnswer, type ProofDraft, type ProofItem } from "./proof";
import { PROOF_KEY, useWorkspace } from "./store";

interface State {
  items: ProofItem[];
  answer: BackAnswer | null;
  left: { reads: number; writes: number } | null;
}
const EMPTY: State = { items: [], answer: null, left: null };

const readLocal = (): State => {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(PROOF_KEY) ?? "{}") } as State;
  } catch {
    return EMPTY;
  }
};

/**
 * The founder's proof and written answer. With accounts on they live only on the server;
 * in demo mode they stay in this browser. Every action resolves to an error message, or null.
 */
export function useProof() {
  const { config, auth, ws } = useWorkspace();
  const [state, setState] = useState<State>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const remote = config.accounts;

  useEffect(() => {
    if (auth === "checking" || auth === "signed_out") return;
    if (!remote) {
      setState(readLocal());
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    fetch("/api/proof", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load"))))
      .then((d: State) => {
        if (!live) return;
        setState({ items: d.items ?? [], answer: d.answer ?? null, left: d.left ?? null });
        setFailed(false);
      })
      .catch(() => live && setFailed(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [remote, auth, ws.id]);

  const send = useCallback(async (body: unknown): Promise<string | null> => {
    try {
      const r = await fetch("/api/proof", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = (await r.json()) as State & { error?: string };
      if (!r.ok) return d.error ?? "That didn't save. Try again.";
      setState({ items: d.items, answer: d.answer, left: d.left });
      return null;
    } catch {
      return "That didn't save. Check your connection and try again.";
    }
  }, []);

  const local = useCallback((fn: (s: State) => State) => {
    const next = fn(readLocal());
    try {
      localStorage.setItem(PROOF_KEY, JSON.stringify(next));
    } catch {
      return "This browser wouldn't save that.";
    }
    setState(next);
    return null;
  }, []);

  const add = useCallback(
    async (drafts: ProofDraft[]) => {
      if (remote) return send({ kind: "add", items: drafts });
      const clean = drafts.map(cleanDraft).filter((d): d is ProofDraft => !!d);
      if (!clean.length) return "Write something first.";
      const now = new Date().toISOString();
      return local((s) => ({ ...s, items: [...s.items, ...clean.map((d) => ({ ...d, id: crypto.randomUUID(), createdAt: now, updatedAt: now }))].slice(0, MAX_ITEMS) }));
    },
    [remote, send, local],
  );

  const edit = useCallback(
    async (id: string, d: ProofDraft) => {
      if (remote) return send({ kind: "update", id, item: d });
      const clean = cleanDraft(d);
      if (!clean) return "Write something first.";
      return local((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...clean, id, createdAt: i.createdAt, updatedAt: new Date().toISOString() } : i)), answer: s.answer && { ...s.answer, stale: true } }));
    },
    [remote, send, local],
  );

  const remove = useCallback(
    async (id: string) =>
      remote ? send({ kind: "delete", id }) : local((s) => ({ ...s, items: s.items.filter((i) => i.id !== id), answer: s.answer && { ...s.answer, stale: true } })),
    [remote, send, local],
  );

  /** Saves the founder's own edit, or confirms the answer still holds after proof changed. */
  const saveAnswer = useCallback(
    async (a: BackAnswer) => {
      if (remote) return send({ kind: "answer", answer: a });
      const clean = cleanAnswer(a);
      return clean ? local((s) => ({ ...s, answer: clean })) : "The first line can't be empty.";
    },
    [remote, send, local],
  );

  const write = useCallback(
    async (note = ""): Promise<string | null> => {
      if (!config.ai) return saveAnswer(rulesAnswer(state.items));
      try {
        const r = await fetch("/api/proof/write", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ intake: ws.intake, profile: ws.profile ?? null, facts: ws.pitchFacts ?? {}, note }),
        });
        const d = (await r.json()) as { answer?: BackAnswer; left?: State["left"]; error?: string };
        if (!r.ok || !d.answer) return d.error ?? "I couldn't write it this time. Try again in a minute.";
        setState((s) => ({ ...s, answer: d.answer!, left: d.left ?? s.left }));
        return null;
      } catch {
        return "I couldn't reach the server. Check your connection and try again.";
      }
    },
    [config.ai, saveAnswer, state.items, ws.intake, ws.profile, ws.pitchFacts],
  );

  return { ...state, loading, failed, add, edit, remove, saveAnswer, write };
}
