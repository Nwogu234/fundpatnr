import type { OutreachItem, Target, Workspace } from "./types";

/**
 * Where each kind of money is handled, in one place:
 *   Apply     anything won by filling in a form (grants, accelerators, prizes, public funding)
 *   Outreach  people and funds you write to (angels, funds, networks)
 * A target's channel isn't enough to tell them apart: an investor with only a website is
 * stored as "Application Portal" too.
 */
const FORM_CATEGORIES = ["grant", "accelerator", "prize", "public_finance"];

export function isApplication(t: Pick<Target, "kind" | "channel" | "category">): boolean {
  if (t.kind === "grant") return true;
  return t.category ? FORM_CATEGORIES.includes(t.category) : t.channel === "Application Portal";
}

/** Splits saved outreach items into people to message and forms (saved before Apply existed). */
export function splitOutreach(ws: Pick<Workspace, "outreach" | "targets">): { people: OutreachItem[]; forms: OutreachItem[] } {
  const category = new Map(ws.targets.map((t) => [t.id, t.category]));
  const people: OutreachItem[] = [];
  const forms: OutreachItem[] = [];
  for (const o of ws.outreach) {
    // Items don't store a category, and a new search can drop the target. A programme's id says what it is.
    const known = category.get(o.targetId);
    const form = known ? isApplication({ ...o, category: known }) : o.kind === "grant" || (o.channel === "Application Portal" && o.targetId.startsWith("programme-"));
    (form ? forms : people).push(o);
  }
  return { people, forms };
}

export const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

/** A stored contact as a link, if it is a web address (with or without https://). */
export function contactUrl(contact: string): string | null {
  const c = contact.trim();
  if (/^https?:\/\/\S+$/i.test(c)) return c;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(c) ? `https://${c}` : null;
}

export type Reach = "email" | "linkedin" | "website" | "none";

/** How the founder can actually reach this person, from what we know about them. */
export function reachOf(o: Pick<OutreachItem, "channel" | "contact">): Reach {
  if (o.channel === "Direct Cold Email" || EMAIL_RE.test(o.contact.trim())) return "email";
  const url = contactUrl(o.contact);
  if (!url) return "none";
  return /(^|\.)linkedin\.com$/i.test(new URL(url).hostname) ? "linkedin" : "website";
}
