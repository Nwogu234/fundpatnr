import { unfilled } from "./templates";
import type { AppTask, Application, Workspace } from "./types";

/**
 * The Documents folder: every paper a founder needs for funding, in one place. Shared by the
 * browser and the server. Pitch documents live in the workspace; uploads live in `documents`.
 */

/** Vercel refuses request bodies over 4.5 MB, so uploads stop a little below that. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** Space for uploads per account, across all its businesses. */
export const STORAGE_LIMIT = { free: 25 * 1024 * 1024, pro: 100 * 1024 * 1024 } as const;

export interface DocKind {
  id: string;
  label: string;
  hint: string;
  group: string;
  /** About the founder, not one business, so it shows in every business they run. */
  personal?: boolean;
}

export const DOC_KINDS: DocKind[] = [
  { id: "registration", group: "Company papers", label: "Company registration", hint: "Your certificate of incorporation, or your country's version of it." },
  { id: "ownership", group: "Company papers", label: "Who owns what", hint: "A list of shareholders and their percentages. Investors call it a cap table." },
  { id: "agreements", group: "Company papers", label: "Agreements", hint: "Shareholder or co-founder agreements, contracts, patents and trademarks." },
  { id: "tax", group: "Company papers", label: "Tax approvals", hint: "For example SEIS advance assurance in the UK. Skip it if your country has nothing like it." },
  { id: "forecast", group: "Money", label: "Financial forecast", hint: "What you expect to earn and spend over the next 12 to 18 months." },
  { id: "accounts", group: "Money", label: "Accounts", hint: "Your latest accounts or management figures, if you're already trading." },
  { id: "cv", group: "People and proof", label: "CVs", hint: "Yours and your co-founders'. Most grants ask for them.", personal: true },
  { id: "letter", group: "People and proof", label: "Letters", hint: "Recommendations, letters of support, or a customer saying they'd buy." },
  { id: "other", group: "Anything else", label: "Other documents", hint: "Business plan, certificates, product photos, anything a form asks for." },
];
export const kindOf = (id: string) => DOC_KINDS.find((k) => k.id === id);

/** Only types that can't run code in a browser. The extension decides, and the bytes must agree. */
export const FILE_TYPES: Record<string, { mime: string; magic?: number[] }> = {
  pdf: { mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: [0x50, 0x4b] },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: [0x50, 0x4b] },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", magic: [0x50, 0x4b] },
  png: { mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  jpeg: { mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
};
export const ACCEPT = Object.keys(FILE_TYPES).map((e) => `.${e}`).join(",");

export function fileType(name: string, head: Uint8Array): string | null {
  const t = FILE_TYPES[name.toLowerCase().split(".").pop() ?? ""];
  return t && (t.magic ?? []).every((b, i) => head[i] === b) ? t.mime : null;
}

/** Types a browser can show by itself; the rest download. */
export const opensInBrowser = (mime: string | null) => mime === "application/pdf" || !!mime?.startsWith("image/");

export const sizeLabel = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export interface StoredDocument {
  id: string;
  kind: string;
  name: string;
  mime: string | null;
  size: number;
  linkUrl: string | null;
  createdAt: string;
}

/** A link that is on now. `doc` is a pitch document's id, or "file:" and an uploaded document's id. */
export interface DocumentShare {
  doc: string;
  token: string;
  views: number;
  lastViewedAt: string | null;
  createdAt: string;
}

export interface DocumentsResponse {
  documents: StoredDocument[];
  shares: DocumentShare[];
  used: number;
  limit: number;
}

export const MADE_IDS = ["summary", "deck", "grant"] as const;
export type MadeId = (typeof MADE_IDS)[number];
export const isMadeId = (s: string): s is MadeId => (MADE_IDS as readonly string[]).includes(s);

export interface MadeDocument {
  id: MadeId;
  name: string;
  about: string;
  href: string;
  exists: boolean;
  /** [Brackets] still to fill. */
  gaps: number;
}

/** The documents FundPatnr writes, and how finished each one is. */
export function madeDocuments(ws: Pick<Workspace, "slides" | "summary" | "grantAnswers">): MadeDocument[] {
  const gapsIn = (texts: string[]) => unfilled(texts.join("\n")).length;
  return [
    {
      id: "summary",
      name: "One-page summary",
      about: "Goes with your first email.",
      href: "/workspace/pitch?tab=summary",
      exists: !!ws.summary?.sections?.length,
      gaps: ws.summary ? gapsIn([ws.summary.tagline, ...ws.summary.sections.map((s) => s.body)]) : 0,
    },
    {
      id: "deck",
      name: "Pitch deck",
      about: "For when they ask for more, and for the call.",
      href: "/workspace/pitch?tab=deck",
      exists: !!ws.slides?.length,
      gaps: gapsIn((ws.slides ?? []).map((s) => [s.headline, s.body, s.stat?.value, s.stat?.label].filter(Boolean).join("\n"))),
    },
    {
      id: "grant",
      name: "Grant answers",
      about: "Written answers to the questions most grants ask.",
      href: "/workspace/pitch?tab=grant",
      exists: !!ws.grantAnswers?.length,
      gaps: gapsIn((ws.grantAnswers ?? []).map((s) => s.body)),
    },
  ];
}

/** Papers the founder's live applications ask for and that aren't ticked off yet. */
export function requestedDocuments(apps: Application[] = []): { app: Application; task: AppTask }[] {
  return apps.filter((a) => a.status !== "submitted").flatMap((app) => app.tasks.filter((t) => t.kind === "document" && !t.done).map((task) => ({ app, task })));
}

/** The best folder for a paper a form asks for, from its name. */
export function guessKind(label: string): string {
  const t = label.toLowerCase();
  if (/\bcvs?\b|résumé|resume|curriculum/.test(t)) return "cv";
  if (/letter|reference|recommendation/.test(t)) return "letter";
  if (/forecast|projection|budget|cash ?flow/.test(t)) return "forecast";
  if (/accounts|financial statement|balance sheet/.test(t)) return "accounts";
  if (/incorporation|registration|registered/.test(t)) return "registration";
  if (/cap table|shareholders?\b(?!.*agreement)/.test(t)) return "ownership";
  if (/agreement|contract|patent|trademark/.test(t)) return "agreements";
  return "other";
}

/**
 * Browser only: switches one document's share link on or off. `doc` is "summary", "deck", "grant"
 * or "file:<id>". Switching on returns the web address to send; if it's already on, the same one.
 * Throws an Error whose message can be shown to the founder.
 */
export async function setDocumentShare(doc: string, on: boolean): Promise<{ share: DocumentShare | null; url: string | null }> {
  const r = await fetch("/api/documents/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc, on }) }).catch(() => null);
  if (!r) throw new Error("I lost the connection, so nothing changed. Try again.");
  const body = (await r.json().catch(() => ({}))) as { share?: DocumentShare | null; error?: string };
  if (!r.ok) throw new Error(body.error ?? "That didn't change. Try again.");
  return { share: body.share ?? null, url: body.share ? shareUrl(body.share) : null };
}

export const shareUrl = (s: Pick<DocumentShare, "token">) => `${window.location.origin}/s/${s.token}`;
