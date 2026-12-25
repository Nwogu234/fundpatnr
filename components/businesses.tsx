"use client";

import { useEffect, useRef, useState } from "react";
import { SpeakInput } from "@/components/SpeakField";
import { LogoTile } from "@/components/onboarding";
import { usePartner } from "@/components/partner";
import { BUSINESS_LIMITS } from "@/lib/limits";
import { useWorkspace } from "@/lib/store";
import type { BusinessSummary } from "@/lib/types";

const nameOf = (b: BusinessSummary) => b.name || "Untitled business";
const UPSELL = `Pro holds up to ${BUSINESS_LIMITS.pro} businesses. Each one gets its own funding plan, funding matches, pitch pack and outreach, all from one sign-in.`;

/** What the switcher and the profile card share: opening, adding, and the plan's limit. */
function useBusinesses() {
  const { businesses, removedBusinesses, businessLimit, openBusiness, changeBusiness, isPro, openUpgrade, ws } = useWorkspace();
  const { say } = usePartner();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const open = async (id: string) => {
    setBusy(id);
    try {
      await openBusiness(id);
    } catch (e) {
      say((e as Error).message);
    }
    setBusy(null);
  };
  const add = () => {
    if (!isPro) openUpgrade(UPSELL);
    else if (businesses.length >= businessLimit) say(`Pro holds ${businessLimit} businesses, and you have ${businesses.length}. Remove one from your Profile page to make room.`);
    else setAdding(true);
  };
  const change = async (action: "remove" | "restore", id: string) => {
    setBusy(id);
    const r = await changeBusiness({ action, id });
    if (r.error) say(r.error);
    setBusy(null);
  };
  return { businesses, removed: removedBusinesses, limit: businessLimit, currentId: ws.id, isPro, adding, setAdding, busy, open, add, change };
}

function Plus() {
  return <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M10 4.5v11M4.5 10h11" /></svg>;
}

/** Header menu: which business is open, and the way to the others. */
export function BusinessSwitcher() {
  const b = useBusinesses();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const current = b.businesses.find((x) => x.id === b.currentId);
  if (!current) return null; // demo mode: one business, saved in the browser

  return (
    <div ref={box} className="relative min-w-0">
      <button
        className="press flex max-w-full items-center gap-1.5 rounded-full border border-ink-200 bg-white py-1.5 pl-3 pr-2 text-[13px] font-medium text-ink hover:border-ink-300"
        aria-expanded={open}
        aria-label={`Business: ${nameOf(current)}. Switch or add another`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="min-w-0 max-w-[200px] truncate">{current.name || "Your business"}</span>
        <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-ink-400 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5.5 8 4.5 4.5L14.5 8" /></svg>
      </button>
      {open && (
        <div className="anim-rise-sm fixed inset-x-4 top-16 z-40 overflow-hidden rounded-2xl border border-ink-100 bg-white p-1.5 shadow-2xl sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-72">
          <p className="px-3 pb-1 pt-2 text-xs text-ink-400">Your businesses</p>
          {b.businesses.map((x) => (
            <button
              key={x.id}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-ink hover:bg-paper disabled:opacity-60"
              aria-current={x.id === b.currentId ? "true" : undefined}
              disabled={!!b.busy}
              onClick={() => (x.id === b.currentId ? setOpen(false) : void b.open(x.id))}
            >
              <LogoTile url={x.logoUrl} name={x.name} color={x.color} size={28} />
              <span className="min-w-0 flex-1 truncate">{nameOf(x)}</span>
              <span className="text-xs text-ink-400">{b.busy === x.id ? "Opening…" : x.id === b.currentId ? "Open now" : ""}</span>
            </button>
          ))}
          <button
            className="mt-1 flex w-full items-center gap-3 rounded-xl border-t border-ink-100 px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-paper"
            onClick={() => {
              setOpen(false);
              b.add();
            }}
          >
            <span className="grid h-7 w-7 place-items-center"><Plus /></span>
            <span className="flex-1">Add a business</span>
            {!b.isPro && <span className="chip bg-mint-50 text-mint-700">Pro</span>}
          </button>
        </div>
      )}
      {b.adding && <AddBusiness onClose={() => b.setAdding(false)} />}
    </div>
  );
}

/** Profile page: every business on the account, with add, open, remove and bring back. */
export function BusinessesCard() {
  const b = useBusinesses();
  const [sure, setSure] = useState<string | null>(null);
  if (!b.businesses.length) return null;

  return (
    <section className="card p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink">Your businesses</h2>
        {b.isPro && <span className="text-xs text-ink-400">{b.businesses.length} of {b.limit}</span>}
      </div>
      <ul className="mt-2">
        {b.businesses.map((x) => (
          <li key={x.id} className="border-t border-ink-100 py-2.5 first:border-0">
            <div className="flex items-center gap-3">
              <LogoTile url={x.logoUrl} name={x.name} color={x.color} size={32} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{nameOf(x)}</span>
              {x.id === b.currentId ? (
                <span className="chip bg-mint-50 text-mint-700">Open now</span>
              ) : (
                <button className="btn-link text-sm" disabled={!!b.busy} onClick={() => void b.open(x.id)} aria-label={`Open ${nameOf(x)}`}>{b.busy === x.id ? "One moment…" : "Open"}</button>
              )}
              {!x.main && x.id !== b.currentId && sure !== x.id && (
                <button className="text-xs text-ink-400 underline-offset-2 hover:text-ink hover:underline" onClick={() => setSure(x.id)} aria-label={`Remove ${nameOf(x)}`}>Remove</button>
              )}
            </div>
            {sure === x.id && (
              <div className="mt-2 rounded-xl bg-paper px-3 py-2.5 text-sm text-ink-600">
                {nameOf(x)} will leave this list and its funding alerts will stop. Nothing is deleted, and you can bring it back from this page.
                <div className="mt-2 flex gap-4">
                  <button className="font-medium text-ink underline underline-offset-2" disabled={!!b.busy} onClick={() => void b.change("remove", x.id).then(() => setSure(null))}>Remove business</button>
                  <button className="text-ink-400 hover:text-ink" onClick={() => setSure(null)}>Keep business</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <button className="btn-ghost mt-3 w-full" onClick={b.add}>
        <Plus /> Add a business {!b.isPro && <span className="chip ml-1 bg-mint-50 text-mint-700">Pro</span>}
      </button>
      {b.isPro && <p className="mt-3 text-xs leading-relaxed text-ink-400">Each business has its own funding plan, funding matches, pitch pack and outreach. Your search, writing and application limits are shared between them.</p>}
      {b.isPro && b.removed.length > 0 && (
        <details className="mt-3 border-t border-ink-100 pt-3 text-sm">
          <summary className="cursor-pointer text-xs text-ink-400">Removed businesses ({b.removed.length})</summary>
          {b.removed.map((x) => (
            <div key={x.id} className="mt-2 flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-ink-600">{nameOf(x)}</span>
              <button className="btn-link shrink-0 text-sm" disabled={!!b.busy} onClick={() => void b.change("restore", x.id)}>Bring back</button>
            </div>
          ))}
        </details>
      )}
      {b.adding && <AddBusiness onClose={() => b.setAdding(false)} />}
    </section>
  );
}

function AddBusiness({ onClose }: { onClose: () => void }) {
  const { changeBusiness, openBusiness } = useWorkspace();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  // Once it exists, trying again only opens it: a failed save must not add it twice.
  const created = useRef<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const submit = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!created.current) {
        const r = await changeBusiness({ action: "add", name: name.trim() });
        if (!r.id) throw new Error(r.error);
        created.current = r.id;
      }
      await openBusiness(created.current);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="add-business-title" className="no-print w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-7 text-left text-ink shadow-2xl backdrop:bg-ink/60 backdrop:backdrop-blur-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2 id="add-business-title" className="font-display text-2xl font-semibold tracking-tight">Add a business</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-600">Your new business gets its own funding plan and funding matches. The business you have open is saved and doesn&apos;t change.</p>
        <label className="mt-5 block text-sm font-medium text-ink-600">
          What is the business or project called?
          <SpeakInput autoFocus wrap="mt-1.5" className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="For example: Amaka Styles" />
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-6 flex gap-2">
          <button className="btn-primary flex-1" disabled={!name.trim() || busy}>{busy ? "Adding…" : "Add this business"}</button>
          <button type="button" className="btn-ghost" onClick={() => dialog.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}
