"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { activeBusiness, openNext, setActiveBusiness } from "./active-business";
import type { AppConfig, BusinessSummary, Intake, Workspace } from "./types";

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
  /** Saves what's unsaved here, then re-reads the workspace (and the server-owned plan) from /api/workspace. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  /** The businesses on this account, with the open one's name as it reads now. Empty in demo mode. */
  businesses: BusinessSummary[];
  removedBusinesses: BusinessSummary[];
  businessLimit: number;
  /** Applications started for the account's other businesses that count towards the shared limit. */
  applicationsElsewhere: number;
  /** Saves what's open, then opens another business. Throws, and stays put, if the save fails. */
  openBusiness: (id: string) => Promise<void>;
  /** Adds an empty business and returns its id, or an error in plain words. */
  changeBusiness: (change: { action: "add"; name: string } | { action: "remove" | "restore"; id: string }) => Promise<{ id?: string; error?: string }>;
}

const WorkspaceContext = createContext<Ctx | null>(null);

interface RemoteResponse {
  workspace: Workspace | null;
  fresh?: boolean;
  id?: string;
  plan?: "free" | "pro";
  email?: string | null;
  businesses?: BusinessSummary[];
  removedBusinesses?: BusinessSummary[];
  businessLimit?: number;
  applicationsElsewhere?: number;
  admin?: boolean;
}

const NO_ACCOUNT = { businesses: [] as BusinessSummary[], removedBusinesses: [] as BusinessSummary[], businessLimit: 1, applicationsElsewhere: 0 };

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
  const [config, setConfig] = useState<AppConfig>({ scoutLive: false, accounts: false, signInReady: false, checkout: false, ai: false });
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState("");
  const [auth, setAuth] = useState<AuthState>("checking");
  const [email, setEmail] = useState<string | null>(null);
  // With accounts on, the plan comes only from the server (set by the Stripe webhook).
  const [serverPlan, setServerPlan] = useState<"free" | "pro">("free");
  const [admin, setAdmin] = useState(false);
  const [remoteLoaded, setRemoteLoaded] = useState(false);
  const [account, setAccount] = useState(NO_ACCOUNT);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Founders use FundPatnr on a phone and a laptop at once. These track whether this device has
  // changes the server hasn't got, so it only saves its own edits and otherwise takes the server's copy.
  const dirty = useRef(false);
  const edits = useRef(0); // edits made here
  const saves = useRef(0); // saves that reached the server
  const latest = useRef(ws);

  const loadRemote = useCallback(async (initial: boolean) => {
    const before = { edits: edits.current, saves: saves.current };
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
    // The business this tab had open was removed, or needs Pro again: the server answered with the
    // first one. Start the page again on that, so nothing here is saved over it.
    if (!initial && remote.id && activeBusiness() && remote.id !== activeBusiness()) {
      openNext(remote.id);
      window.location.href = "/workspace";
      return null;
    }
    if (initial) setActiveBusiness(remote.id ?? null);
    const known = [...(remote.businesses ?? []), ...(remote.removedBusinesses ?? [])];
    setAccount({
      businesses: remote.businesses ?? [],
      removedBusinesses: remote.removedBusinesses ?? [],
      businessLimit: remote.businessLimit ?? 1,
      applicationsElsewhere: remote.applicationsElsewhere ?? 0,
    });
    setAuth("signed_in");
    setEmail(remote.email ?? null);
    const plan = remote.plan === "pro" ? "pro" : "free";
    setServerPlan(plan);
    // Nothing unsaved here, and nothing changed while we were asking: the server's copy is the newest.
    const takeRemote = initial || (!dirty.current && before.edits === edits.current && before.saves === saves.current);
    if (!remote.workspace) dirty.current = true;
    setAdmin(remote.admin === true);
    setWs((cur) => {
      if (remote.workspace) {
        if (takeRemote) return { ...newWorkspace(), ...remote.workspace, plan };
        return { ...cur, id: remote.workspace.id, plan, outreach: mergeOutreach(cur.outreach, remote.workspace.outreach ?? []) };
      }
      // This browser's copy is another of their businesses: this one starts empty.
      if (initial && cur.id !== remote.id && known.some((b) => b.id === cur.id)) return { ...newWorkspace(), id: remote.id ?? cur.id, plan };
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

  /** Sends this device's unsaved changes, if there are any. A failed save stays unsaved and is tried again. */
  const save = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (!dirty.current) return;
    const at = edits.current;
    const body = JSON.stringify({ workspace: latest.current });
    try {
      // keepalive lets the save finish after the app is closed; browsers only allow it for small bodies.
      const r = await fetch("/api/workspace", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: body.length < 30_000 });
      if (r.status === 401) setAuth("signed_out");
      if (r.ok) {
        saves.current += 1;
        if (at === edits.current) dirty.current = false;
      }
    } catch {
      /* offline: tried again on the next edit, or when the connection or the founder comes back */
    }
  }, []);

  // Pick up worker status changes when the founder comes back to the tab.
  useEffect(() => {
    if (!config.accounts || auth !== "signed_in") return;
    const onFocus = () => {
      // Phones freeze an app the moment you leave it, so save now rather than after the usual pause.
      if (document.visibilityState === "hidden") void save();
      else void save().then(() => loadRemote(false));
    };
    const onOnline = () => void save();
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("online", onOnline);
    };
  }, [config.accounts, auth, loadRemote, save]);

  // Persist on change.
  useEffect(() => {
    latest.current = ws;
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ws));
    } catch {
      /* ignore */
    }
    if (config.accounts && auth === "signed_in" && remoteLoaded && dirty.current) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void save(), 800);
    }
  }, [ws, ready, config.accounts, auth, remoteLoaded, save]);

  const refresh = useCallback(async () => {
    if (!config.accounts) return;
    await save();
    await loadRemote(false);
  }, [config.accounts, loadRemote, save]);

  const signOut = useCallback(async () => {
    // Clear this browser's copy first, so the next person on this device starts clean.
    setActiveBusiness(null);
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
    dirty.current = true;
    edits.current += 1;
    setWs((w) => ({ ...fn(w), updatedAt: new Date().toISOString() }));
  }, []);

  const reset = useCallback(() => {
    dirty.current = true;
    edits.current += 1;
    setWs((w) => ({ ...newWorkspace(), id: w.id, plan: w.plan }));
  }, []);

  const openBusiness = useCallback(
    async (id: string) => {
      if (id === activeBusiness()) return;
      await save();
      if (dirty.current) throw new Error("I couldn't save this business just now, so I've stayed here. Check your connection and try again.");
      openNext(id);
      // A full page load, not a swap in place: work still running for this business (a search, a
      // draft) must not land in the next one.
      window.location.href = window.location.pathname === "/workspace/talk" ? "/workspace/talk" : "/workspace";
      await new Promise(() => {});
    },
    [save],
  );

  const changeBusiness = useCallback<Ctx["changeBusiness"]>(
    async (change) => {
      const r = await fetch("/api/businesses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(change) }).catch(() => null);
      const data = ((await r?.json().catch(() => null)) ?? {}) as { id?: string; error?: string };
      if (!r?.ok) return { error: data.error ?? "That didn't go through. Check your connection and try again." };
      if (change.action !== "add") await loadRemote(false);
      return { id: data.id };
    },
    [loadRemote],
  );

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
        ...account,
        businesses: account.businesses.map((b) => (b.id === ws.id ? { ...b, name: ws.profile?.name.trim() || ws.intake.companyName.trim(), logoUrl: ws.profile?.logoUrl ?? "", color: ws.profile?.colors[0] } : b)),
        openBusiness,
        changeBusiness,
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
