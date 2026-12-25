import { NextResponse, type NextRequest } from "next/server";
import { aiBriefing } from "@/lib/ai";
import { LANGUAGES } from "@/lib/native";
import { aiReadProfile } from "@/lib/profile/discover";
import type { Intake } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const intake: Intake = { founderName: "Amaka Obi", companyName: "Amaka Styles", building: "I make and sell ready-to-wear clothes for working women from my shop in Lagos and on Instagram", stage: "revenue", spend: "3 industrial sewing machines and fabric for 500 pieces", status: "sole_trader", location: "Lagos, Nigeria", ask: 2533, askLocal: { amount: 5_000_000, currency: "NGN" } };

/** Founders describing their business in their own words. The profile should come back in plain English with every number kept. */
const SAID = [
  { said: "I dey sell ready made clothes for women wey dey work for office for Yaba. Dem dey buy for my shop and for Instagram, like 60 orders every month. I get business name for CAC. I wan buy three sewing machine and cloth for 500 pieces.", has: ["60", "500"] },
  { said: "Vendo tamales en un puesto en Guadalajara, unos 200 al día. Quiero comprar otra vaporera y contratar a una persona.", has: ["200"] },
  { said: "Mo ń ta aṣọ fún àwọn obìnrin ní Ìbàdàn. Àwọn oníbàárà 40 ló ń rà lọ́dọ̀ mi lóṣooṣù.", has: ["40"] },
];

/** Tries reading a founder's own words (default), or their plan in one language (?plan=pcm). Same access rule as match-eval; nothing is saved. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const allowed = process.env.VERCEL_ENV === "preview" || (!!secret && req.headers.get("authorization") === `Bearer ${secret}`);
  if (!allowed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "ANTHROPIC_API_KEY isn't set for this environment" }, { status: 503 });
  const plan = req.nextUrl.searchParams.get("plan");
  if (plan) {
    if (!LANGUAGES.some((l) => l.id === plan)) return NextResponse.json({ error: "No such language" }, { status: 400 });
    const began = Date.now();
    const reply = await aiBriefing({ ...intake, speak: plan });
    return NextResponse.json({ ms: Date.now() - began, briefing: reply?.briefing ?? null });
  }
  const results = await Promise.all(
    SAID.map(async (c) => {
      const profile = await aiReadProfile({ site: null, about: "", said: c.said, companyName: "", officers: [] });
      const text = JSON.stringify(profile);
      return { pass: !!profile && c.has.every((x) => text.includes(x)), said: c.said, profile };
    }),
  );
  return NextResponse.json({ passed: results.filter((r) => r.pass).length, of: results.length, results });
}
