"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AppConfig, Intake, Workspace } from "./types";

import { FREE_EXPORT_LIMIT, FREE_MATCH_LIMIT } from "./limits";

export { FREE_EXPORT_LIMIT, FREE_MATCH_LIMIT };
const STORAGE_KEY = "fundpatnr.workspace.v1";
/** Where "Why you" keeps proof when there are no accounts. With accounts on it is never stored in the browser. */
export const PROOF_KEY = "fundpatnr.proof.v1";

export const EMPTY_INTAKE: Intake = {
  founderName: "",
  companyName: "",
  building: "",
  stage: "",
  spend: "",
  status: "",
  location: "",
  ask: 50000,
  moveTo: "",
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

export type AuthState = "demo" | "checking" | "signed_out" | "signed_in";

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
  /** True for the FundPatnr team, as decided by the server. */
  admin: boolean;
  /** "demo" when no database is configured (localStorage only). */
  auth: AuthState;
  email: string | null;
  /** Re-reads the workspace (and the server-owned plan) from /api/workspace. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const WorkspaceContext = createContext<Ctx | null>(null);

interface RemoteResponse {
  workspace: Workspace | null;
  fresh?: boolean;
  id?: string;
  plan?: "free" | "pro";
  email?: string | null;
  admin?: boolean;
}

/** Keeps whichever copy of each outreach item is newer, so worker updates show up. */
function mergeOutreach(local: Workspace["outreach"], remote: Workspace["outreach"]) {
  const byId = new Map(remote.map((o) => [o.id, o]));
  const merged = local.map((o) => {
    const r = byId.get(o.id);
    byId.delete(o.id);
    return r && r.updatedAt > o.updatedAt ? r : o;
  });
  return [...merged, ...byId.values()];
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [ws, setWs] = useState<Workspace>(() => newWorkspace());
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<AppConfig>({ scoutLive: false, outreachLive: false, accounts: false, signInReady: false, checkout: false, ai: false });
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState("");
  const [auth, setAuth] = useState<AuthState>("checking");
  const [email, setEmail] = useState<string | null>(null);
  // With accounts on, the plan comes only from the server (set by the Stripe webhook).
  const [serverPlan, setServerPlan] = useState<"free" | "pro">("free");
  const [admin, setAdmin] = useState(false);
  const [remoteLoaded, setRemoteLoaded] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadRemote = useCallback(async (initial: boolean) => {
    const r = await fetch("/api/workspace", { cache: "no-store" });
    if (r.status === 401) {
      setAuth("signed_out");
      return null;
    }
    if (!r.ok) {
      // Sign-in not configured (503) or the server is down: show the sign-in screen,
      // which explains the problem, rather than spinning forever.
      if (initial) setAuth("signed_out");
      return null;
    }
    const remote = (await r.json()) as RemoteResponse;
    setAuth("signed_in");
    setEmail(remote.email ?? null);
    const plan = remote.plan === "pro" ? "pro" : "free";
    setServerPlan(plan);
    setAdmin(remote.admin === true);
    setWs((cur) => {
      if (remote.workspace) {
        if (initial) return { ...remote.workspace, plan };
        return { ...cur, id: remote.workspace.id, plan, outreach: mergeOutreach(cur.outreach, remote.workspace.outreach ?? []) };
      }
      // A brand-new account: keep what they already did in this browser, under the server's id.
      return { ...cur, id: remote.id ?? cur.id, plan };
    });
    setRemoteLoaded(true);
    return plan;
  }, []);

  // Load from localStorage, then (if accounts are on) from the server.
  useEffect(() => {
    let local: Workspace | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) local = { ...newWorkspace(), ...JSON.parse(raw) } as Workspace;
    } catch {
      /* storage unavailable */
    }
    const base = local ?? newWorkspace();

    // Stripe return: /workspace?upgraded=1. Never trust it to unlock Pro; just tidy
    // the URL and re-read the plan the webhook wrote.
    const params = new URLSearchParams(window.location.search);
    const upgraded = params.get("upgraded") === "1";
    if (upgraded) {
      params.delete("upgraded");
      const q = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (q ? `?${q}` : ""));
    }
    setWs(base);
    setReady(true);

    fetch("/api/config")
      .then((r) => r.json())
      .then(async (c: AppConfig) => {
        setConfig(c);
        if (!c.accounts) {
          setAuth("demo");
          return;
        }
        const plan = await loadRemote(true);
        // The webhook can land a few seconds after Stripe redirects back. Re-check briefly.
        if (upgraded && plan === "free") {
          for (const wait of [2000, 4000, 8000]) {
            await new Promise((res) => setTimeout(res, wait));
            if ((await loadRemote(false)) === "pro") break;
          }
        }
      })
      .catch(() => setAuth((a) => (a === "checking" ? "demo" : a)));
  }, [loadRemote]);

  // Pick up worker status changes when the founder comes back to the tab.
  useEffect(() => {
    if (!config.accounts || auth !== "signed_in") return;
    const onFocus = () => {
      if (document.visibilityState === "visible") void loadRemote(false);
    };
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [config.accounts, auth, loadRemote]);

  // Persist on change.
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ws));
    } catch {
      /* ignore */
    }
    if (config.accounts && auth === "signed_in" && remoteLoaded) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        fetch("/api/workspace", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ workspace: ws }),
        })
          .then((r) => {
            if (r.status === 401) setAuth("signed_out");
          })
          .catch(() => {});
      }, 800);
    }
  }, [ws, ready, config.accounts, auth, remoteLoaded]);

  const refresh = useCallback(async () => {
    if (config.accounts) await loadRemote(false);
  }, [config.accounts, loadRemote]);

  const signOut = useCallback(async () => {
    // Clear this browser's copy first, so the next person on this device starts clean.
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(PROOF_KEY);
    } catch {
      /* ignore */
    }
    if (config.accounts) {
      const { signOut: authSignOut } = await import("next-auth/react");
      await authSignOut({ redirectTo: "/workspace" }).catch(() => (window.location.href = "/workspace"));
    } else {
      window.location.href = "/workspace";
    }
  }, [config.accounts]);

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

  // Accounts on: only the server's plan counts. Demo mode: the browser's copy.
  const isPro = config.accounts ? serverPlan === "pro" : ws.plan === "pro";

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
        admin,
        auth,
        email,
        refresh,
        signOut,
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
