import { NextResponse, type NextRequest } from "next/server";
import { asTest } from "@/lib/claude-usage";
import { db } from "@/lib/server";
import { extractPage } from "@/lib/funding/extract";
import { FUNDING_LISTS, linksOn } from "@/lib/funding/lists";
import { readPage } from "@/lib/funding/reader";
import { hostOf, whyTrusted, wikidataSites, yearsRegistered } from "@/lib/funding/trust";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Checks that funding pages can still be read, with real Claude and nothing saved.
 *   ?u=https://...   read one page and show what Claude pulled out
 *   ?u=...&funder=Name   also say whether the radar would trust the link without a web search
 *                        (add &trust=only to skip the paid read)
 *   ?lists=1         fetch every funding list and show the grants found on each
 * Open on preview deployments (which Vercel keeps private); elsewhere it needs
 * `Authorization: Bearer CRON_SECRET`.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const allowed = process.env.VERCEL_ENV === "preview" || (!!secret && req.headers.get("authorization") === `Bearer ${secret}`);
  if (!allowed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (req.nextUrl.searchParams.get("lists")) {
    const out = await Promise.all(FUNDING_LISTS.map(async (l) => {
      const { links, errors } = await linksOn(l);
      return { list: l.name, found: links.length, sample: links.slice(0, 12), errors };
    }));
    return NextResponse.json(out);
  }
  const u = req.nextUrl.searchParams.get("u");
  const pool = db();
  if (!u || !pool) return NextResponse.json({ error: "Pass ?u= or ?lists=1, with a database configured" }, { status: 400 });
  const started = Date.now();
  try {
    const funder = req.nextUrl.searchParams.get("funder");
    const [trusted, wikidata, years] = funder ? await Promise.all([whyTrusted(pool, u, funder), wikidataSites(funder), yearsRegistered(hostOf(u))]) : [];
    if (req.nextUrl.searchParams.get("trust") === "only") return NextResponse.json({ trusted, wikidata, years, ms: Date.now() - started });
    const page = await readPage(pool, u);
    if (!page) return NextResponse.json({ error: "page couldn't be fetched" }, { status: 502 });
    const found = await asTest(() => extractPage(u, page.text));
    return NextResponse.json({ trusted, via: page.via, chars: page.text.length, ms: Date.now() - started, ...found });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message, ms: Date.now() - started }, { status: 500 });
  }
}
