"use client";

import { usePartner } from "@/components/partner";
import { splitOutreach } from "./reach";
import { useWorkspace } from "./store";
import { draftForTarget } from "./templates";
import type { OutreachItem, Target, Workspace } from "./types";

/** Asks Claude for a first message, using the founder's story and any research on this funder. Null if it can't. */
export async function draftMessage(ws: Workspace, t: Target): Promise<{ subject: string; body: string } | null> {
  try {
    const r = await fetch("/api/ai/draft", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ intake: ws.intake, briefing: ws.briefing, facts: ws.pitchFacts, target: t }),
    });
    if (!r.ok) return null;
    const d = (await r.json()) as { subject?: string; body?: string };
    return d.subject && d.body ? { subject: d.subject, body: d.body } : null;
  } catch {
    return null;
  }
}

/** Puts an investor in Outreach with a first draft, then improves the draft in the background. */
export function useWriteTo() {
  const { ws, update, config } = useWorkspace();
  const { celebrate, say } = usePartner();

  return (t: Target, el?: Element | null) => {
    const people = splitOutreach(ws).people;
    if (people.some((o) => o.targetId === t.id)) return;
    const what = t.channel === "Warm Intro / LinkedIn" ? "a LinkedIn note" : "a first message";
    if (people.length === 0) celebrate(<>I&apos;ve drafted your first message, to {t.name}. Open Outreach to read and send it.</>, el);
    else say(<>I&apos;ve drafted {what} to {t.name}. Open Outreach to read and send it.</>);
    const now = new Date().toISOString();
    const item: OutreachItem = {
      id: `out-${t.id}-${Date.now().toString(36)}`,
      targetId: t.id,
      targetName: t.name,
      targetOrg: t.org,
      kind: t.kind,
      channel: t.channel,
      contact: t.contact,
      ...draftForTarget(ws.intake, ws.briefing, t),
      mode: "review",
      approved: false,
      status: "Draft",
      createdAt: now,
      updatedAt: now,
    };
    update((w) => ({ ...w, outreach: [...w.outreach, item] }));
    if (!config.ai) return;
    void draftMessage(ws, t).then((d) => {
      if (!d) return;
      // Only replace the template if the founder hasn't started editing it.
      update((w) => ({ ...w, outreach: w.outreach.map((o) => (o.id === item.id && o.updatedAt === item.updatedAt ? { ...o, ...d, updatedAt: new Date().toISOString() } : o)) }));
    });
  };
}
