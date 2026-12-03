"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AppConfig, Intake, Workspace } from "./types";

export const FREE_MATCH_LIMIT = 3;
export const FREE_EXPORT_LIMIT = 3;
const STORAGE_KEY = "fundpatnr.workspace.v1";

export const EMPTY_INTAKE: Intake = {
  founderName: "",
  companyName: "",
  building: "",
  stage: "",
  spend: "",
  status: "",
  location: "",
  ask: 50000,
};

function uuid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function newWorkspace(): Workspace {
  return {
    id: uuid(),
    plan: "free",
    intake: EMPTY_INTAKE,
    briefing: null,
    checklistOverrides: {},
    targets: [],
    scoutedAt: null,
    scoutSource: null,
    outreach: [],
    slides: null,
    grantAnswers: null,
    exportsUsed: 0,
    updatedAt: new Date().toISOString(),
  };
}

interface Ctx {
  ws: Workspace;
  ready: boolean;
  config: AppConfig;
  update: (fn: (w: Workspace) => Workspace) => void;
  reset: () => void;
  upgradeOpen: boolean;
  upgradeReason: string;
  openUpgrade: (reason?: string) => void;
  closeUpgrade: () => void;
  consumeExport: () => boolean; // returns false if gated
  isPro: boolean;
}

const WorkspaceContext = createContext<Ctx | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [ws, setWs] = useState<Workspace>(() => newWorkspace());
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<AppConfig>({ scoutLive: false, outreachLive: false, supabase: false, checkout: false });
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState("");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load from localStorage, then (if Supabase is configured) from the server.
  useEffect(() => {
    let local: Workspace | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) local = { ...newWorkspace(), ...JSON.parse(raw) } as Workspace;
    } catch {
      /* storage unavailable */
    }
    const base = local ?? newWorkspace();

    // Stripe return: /workspace?upgraded=1
    const params = new URLSearchParams(window.location.search);
    if (params.get("upgraded") === "1") {
      base.plan = "pro";
      params.delete("upgraded");
      const q = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (q ? `?${q}` : ""));
    }
    setWs(base);
    setReady(true);

    fetch("/api/config")
      .then((r) => r.json())
      .then((c: AppConfig) => {
        setConfig(c);
        if (c.supabase) {
          return fetch(`/api/workspace?id=${base.id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((remote: { workspace?: Workspace } | null) => {
              if (remote?.workspace && remote.workspace.updatedAt > base.updatedAt) {
                setWs((cur) => ({ ...remote.workspace!, plan: cur.plan === "pro" ? "pro" : remote.workspace!.plan }));
              }
            });
        }
      })
      .catch(() => {});
  }, []);

  // Persist on change.
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ws));
    } catch {
      /* ignore */
    }
    if (config.supabase) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        fetch("/api/workspace", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ workspace: ws }),
        }).catch(() => {});
      }, 800);
    }
  }, [ws, ready, config.supabase]);

  const update = useCallback((fn: (w: Workspace) => Workspace) => {
    setWs((w) => ({ ...fn(w), updatedAt: new Date().toISOString() }));
  }, []);

  const reset = useCallback(() => {
    setWs((w) => ({ ...newWorkspace(), plan: w.plan }));
  }, []);

  const openUpgrade = useCallback((reason = "") => {
    setUpgradeReason(reason);
    setUpgradeOpen(true);
  }, []);

  const isPro = ws.plan === "pro";

  const consumeExport = useCallback(() => {
    if (isPro) return true;
    if (ws.exportsUsed >= FREE_EXPORT_LIMIT) {
      openUpgrade("You've used your 3 free template exports. Go Pro for unlimited copies and PDF exports.");
      return false;
    }
    update((w) => ({ ...w, exportsUsed: w.exportsUsed + 1 }));
    return true;
  }, [isPro, ws.exportsUsed, openUpgrade, update]);

  return (
    <WorkspaceContext.Provider
      value={{
        ws,
        ready,
        config,
        update,
        reset,
        upgradeOpen,
        upgradeReason,
        openUpgrade,
        closeUpgrade: () => setUpgradeOpen(false),
        consumeExport,
        isPro,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
