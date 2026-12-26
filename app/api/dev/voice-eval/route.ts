import { NextResponse, type NextRequest } from "next/server";
import { asTest } from "@/lib/claude-usage";
import type { Intake } from "@/lib/types";
import type { VoiceField } from "@/lib/voice";
import { aiVoice } from "@/lib/voice-ai";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const intake: Intake = { founderName: "Ada Obi", companyName: "HireADrone", building: "A marketplace where farms book licensed drone pilots", stage: "live", spend: "£30k to build booking, £20k to sign up 200 farms", status: "uk_ltd", location: "Leeds", ask: 50000, moveTo: "" };
const field = (key: string, label: string, value: string, kind: VoiceField["kind"] = "text"): VoiceField => ({ key, label, value, kind });
const fields = [
  field("intake.ask", "Amount you're raising", "50000", "money"),
  field("intake.spend", "What the money is for", intake.spend),
  field("profile.traction", "Your results so far", "340 pilots signed up and 12 farms have booked."),
  field("slide.1.headline", "Slide 2, Problem: headline", "Farms wait three weeks for a crop survey"),
  field("slide.4.body", "Slide 5, Traction: points", "340 pilots signed up\n12 farms have booked"),
  field("app.ap1.q1", "Innovate UK: What is the need?", "Farms wait three weeks for a survey, and lose crops while they wait."),
];
const shares = [{ key: "oneliner", label: "One-line description" }, { key: "summary", label: "One-page summary" }, { key: "deck", label: "Pitch deck" }];
const snapshot = "Company stage: live\nApplication: Innovate UK, drafted, 1 of 1 questions answered, deadline 2027-01-20";

/** What each spoken request should come back as: the kind, and what must be (or mustn't be) in it. */
const CASES: { said: string; kind: string; has?: string[]; not?: string[] }[] = [
  { said: "um so we've now got like four hundred and twenty pilots signed up", kind: "change", has: ["420", "12 farms"], not: ["340"] },
  { said: "make the ask seventy five thousand", kind: "change", has: ["75000"] },
  { said: "change my ask to ninety thousand dollars", kind: "unclear", not: ["90000"] },
  { said: "make the problem slide punchier", kind: "change", has: ["slide.1.headline"], not: ["slide.4"] },
  { said: "in the innovate uk answer say it costs farms money too", kind: "change", has: ["app.ap1.q1"], not: ["£"] },
  { said: "how many farms have booked", kind: "answer", has: ["12"] },
  { said: "how much revenue did we make last month", kind: "answer", not: ["£"] },
  { said: "can you get that one pager ready for me to whatsapp", kind: "share", has: ["summary"] },
  { said: "email my deck over to sarah at the fund", kind: "share", has: ["\"deck\""], not: ["sent"] },
  { said: "submit my innovate application", kind: "open", has: ["/workspace/apply"] },
];

/** Tries the Talk screen's requests against Claude. Same access rule as match-eval; nothing is saved. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const allowed = process.env.VERCEL_ENV === "preview" || (!!secret && req.headers.get("authorization") === `Bearer ${secret}`);
  if (!allowed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "ANTHROPIC_API_KEY isn't set for this environment" }, { status: 503 });
  const results = await Promise.all(
    CASES.map(async (c) => {
      const began = Date.now();
      const reply = await asTest(() => aiVoice({ said: c.said, intake, fields, shares, snapshot }));
      const text = JSON.stringify(reply);
      const pass = reply?.kind === c.kind && (c.has ?? []).every((x) => text.includes(x)) && !(c.not ?? []).some((x) => text.includes(x));
      return { pass, said: c.said, expected: c.kind, ms: Date.now() - began, reply };
    }),
  );
  return NextResponse.json({ passed: results.filter((r) => r.pass).length, of: results.length, results });
}
