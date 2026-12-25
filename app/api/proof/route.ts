import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { cleanAnswer, cleanDraft, MAX_ITEMS } from "@/lib/proof";
import { addProof, deleteProof, loadAnswer, loadProof, runsLeft, saveAnswer, updateProof } from "@/lib/proof-db";
import { UUID_RE } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Access = Extract<Awaited<ReturnType<typeof requireWorkspace>>, { mode: "auth" }>;

const state = async (a: Access) => {
  const [items, answer, reads, writes] = await Promise.all([loadProof(a), loadAnswer(a), runsLeft(a, "reads"), runsLeft(a, "writes")]);
  return NextResponse.json({ items, answer, left: { reads, writes } }, { headers: { "cache-control": "private, no-store" } });
};

/** The signed-in founder's proof and written answer. Nobody else can read them. */
export async function GET() {
  const access = await requireWorkspace();
  if (access.mode === "demo") return NextResponse.json({ demo: true });
  if (access.mode === "denied") return access.res;
  return state(access);
}

/**
 *   { kind: "add", items: [...] }     keep new proof (typed, or ticked after reading a file)
 *   { kind: "update", id, item }
 *   { kind: "delete", id }
 *   { kind: "answer", answer }        the founder's own edit of the written answer
 * Each one returns the full, current state.
 */
export async function POST(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "demo") return NextResponse.json({ error: "Sign in first." }, { status: 404 });
  if (access.mode === "denied") return access.res;

  const raw = await req.text();
  if (raw.length > 60_000) return NextResponse.json({ error: "That's too much in one go." }, { status: 413 });
  const body = (() => { try { return JSON.parse(raw) as Record<string, unknown>; } catch { return null; } })();
  const id = typeof body?.id === "string" && UUID_RE.test(body.id) ? body.id : "";

  if (body?.kind === "add") {
    const drafts = (Array.isArray(body.items) ? body.items : []).slice(0, 10).map(cleanDraft).filter((d) => !!d);
    if (!drafts.length) return NextResponse.json({ error: "Write something first." }, { status: 400 });
    if ((await loadProof(access)).length + drafts.length > MAX_ITEMS) return NextResponse.json({ error: `That's more than ${MAX_ITEMS} pieces of proof. Remove the weakest ones first: a few strong ones work better.` }, { status: 400 });
    for (const d of drafts) await addProof(access, d);
    return state(access);
  }
  if (body?.kind === "update" && id) {
    const d = cleanDraft(body.item);
    if (!d) return NextResponse.json({ error: "Write something first." }, { status: 400 });
    if (!(await updateProof(access, id, d))) return NextResponse.json({ error: "That one is gone. Refresh the page." }, { status: 404 });
    return state(access);
  }
  if (body?.kind === "delete" && id) {
    await deleteProof(access, id);
    return state(access);
  }
  if (body?.kind === "answer") {
    const answer = cleanAnswer(body.answer);
    if (!answer) return NextResponse.json({ error: "The first line can't be empty." }, { status: 400 });
    await saveAnswer(access, answer);
    return state(access);
  }
  return NextResponse.json({ error: "Unknown request" }, { status: 400 });
}
