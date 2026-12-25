import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { readWebsite } from "@/lib/profile/discover";
import { cleanLink, MAX_FILE_BYTES, type ProofSource } from "@/lib/proof";
import { aiReadProof } from "@/lib/proof-ai";
import { countRun, runsLeft } from "@/lib/proof-db";
import { fileToBlock, textBlock, type FileBlock } from "@/lib/proof-file";
import type { Intake } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * Reads one CV, letter or portfolio (a file, pasted text or a web page) and suggests proof from it.
 * The document is never stored: it's held in memory for this request, sent to Claude to read, and
 * dropped. Only the lines the founder then ticks are saved, by /api/proof.
 */
export async function POST(req: NextRequest) {
  const access = await requireWorkspace();
  const blocked = await aiGate(access);
  if (blocked || access.mode !== "auth") return blocked ?? NextResponse.json({ ai: false }, { status: 404 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE_BYTES + 200_000) return fail("That file is over 4 MB. Save a smaller version and try again.", 413);
  if ((await runsLeft(access, "reads")) < 1) {
    return fail(access.plan === "pro" ? "That's all the documents your plan reads in 30 days. You can still answer the questions yourself." : "That's all the documents the free plan reads in 30 days. You can still answer the questions yourself, or upgrade to Pro for more.", 429);
  }

  const form = await req.formData().catch(() => null);
  if (!form) return fail("I didn't get that file. Try again.");
  const intake = (() => { try { return JSON.parse(String(form.get("intake") ?? "")) as Intake; } catch { return null; } })();
  if (!intake || typeof intake.building !== "string" || JSON.stringify(intake).length > 20_000) return fail("Set up your profile first.");

  const file = form.get("file");
  const pasted = String(form.get("text") ?? "").trim();
  const link = cleanLink(form.get("link"));
  let input: { block: FileBlock; text?: string };
  let source: ProofSource;
  let sourceName = "";

  if (file instanceof File) {
    if (file.size > MAX_FILE_BYTES) return fail("That file is over 4 MB. Save a smaller version and try again.", 413);
    const r = fileToBlock(Buffer.from(await file.arrayBuffer()));
    if ("error" in r) return fail(r.error, 422);
    input = r;
    source = "file";
    sourceName = file.name.slice(0, 200);
  } else if (pasted) {
    if (pasted.length < 40) return fail("Paste a bit more, so there's something to read.");
    input = textBlock(pasted);
    source = "paste";
  } else if (link) {
    if (/(^|\.)linkedin\.com$/i.test(new URL(link).hostname)) return fail("LinkedIn doesn't let other apps read its pages. Open your LinkedIn profile, choose More, then Save to PDF, and upload that here.", 422);
    const page = await readWebsite(link);
    if (!page || page.text.length < 80) return fail("I couldn't read that page. It may need a login. Paste the words from it instead.", 422);
    input = textBlock(page.text);
    source = "link";
    sourceName = page.finalUrl.slice(0, 200);
  } else {
    return fail("Choose a file, paste some text or add a link.");
  }

  const out = await aiReadProof(input, intake);
  await logAi(access, "proof_read", !!out);
  if (!out) return fail("I couldn't read that one this time. Try again in a minute, or type the main points in yourself.", 502);
  await countRun(access, "reads");
  // PDFs and photos can't be compared with their text here, so the founder is asked to check quotes.
  return NextResponse.json({ aboutFounder: out.aboutFounder, checkQuotes: !input.text, items: out.items.map((i) => ({ ...i, source, ...(sourceName ? { sourceName } : {}), ...(source === "link" ? { link } : {}) })) });
}
