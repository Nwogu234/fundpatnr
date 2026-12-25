import { after, NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { addFinds, decideLead, listLeads, runRadar } from "@/lib/funding/radar";
import { parseFinds } from "@/lib/radar";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/** Admins only: finds go into the funding database every founder shares. */
async function requireAdmin() {
  const access = await requireWorkspace();
  if (access.mode === "denied") return { res: access.res };
  if (access.mode !== "auth" || !access.admin) return { res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { db: access.db };
}

/** What the social media radar has sent in, and how each check went. */
export async function GET() {
  const a = await requireAdmin();
  if (a.res) return a.res;
  return NextResponse.json({ leads: await listLeads(a.db) });
}

/** { text } adds Muse's answer. { id, action: "add" | "bin" } settles a find that needs a look. */
export async function POST(req: NextRequest) {
  const a = await requireAdmin();
  if (a.res) return a.res;
  const body = (await req.json().catch(() => ({}))) as { text?: unknown; id?: unknown; action?: unknown };

  if (typeof body.text === "string") {
    if (body.text.length > 100_000) return NextResponse.json({ error: "That's too long. Paste Muse's answer in two halves." }, { status: 413 });
    const finds = parseFinds(body.text);
    if (!finds.length) {
      return NextResponse.json({ error: "I couldn't find any funding in that. Ask Muse: \"Give me the list again, using exactly the lines I asked for\", then paste its new answer." }, { status: 400 });
    }
    const result = await addFinds(a.db, finds);
    if (result.added) after(() => runRadar(a.db, 200));
    return NextResponse.json({ ok: true, ...result });
  }

  const id = Number(body.id);
  if (!Number.isInteger(id) || (body.action !== "add" && body.action !== "bin")) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (!(await decideLead(a.db, id, body.action))) return NextResponse.json({ error: "That one has already been decided." }, { status: 409 });
  if (body.action === "add") after(() => runRadar(a.db, 200));
  return NextResponse.json({ ok: true });
}
