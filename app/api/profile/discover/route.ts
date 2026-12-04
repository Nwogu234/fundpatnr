import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { aiReadProfile, companyRecord, emptyProfile, readWebsite, rulesProfile } from "@/lib/profile/discover";
import type { CompanyProfile, FactSource } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Reads the founder's website, their Companies House record and any About text they pasted,
 * and returns a draft company profile for them to check. Nothing is saved here: the founder
 * confirms or corrects it first, and the browser saves it with the rest of the workspace.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { website?: string; linkedin?: string; about?: string; companyNumber?: string };
  const website = String(body.website ?? "").trim().slice(0, 300);
  const linkedin = String(body.linkedin ?? "").trim().slice(0, 300);
  const about = String(body.about ?? "").slice(0, 8000);
  const companyNumber = String(body.companyNumber ?? "").trim().slice(0, 12);

  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;

  const p: CompanyProfile = { ...emptyProfile(), website, linkedin, pastedAbout: about, foundAt: new Date().toISOString() };
  const src: Partial<Record<string, FactSource>> = {};
  const set = <K extends keyof CompanyProfile>(k: K, v: CompanyProfile[K], from: FactSource) => {
    if (v === "" || v == null || (Array.isArray(v) && !v.length)) return;
    p[k] = v;
    src[k] = from;
  };

  const [site, company] = await Promise.all([website ? readWebsite(website) : null, companyNumber ? companyRecord(companyNumber) : null]);

  if (website && !site) p.notes.push("I couldn't open your website. Check the address, or fill in the details below yourself.");
  if (site) {
    p.website = site.finalUrl;
    set("logoUrl", site.logoUrl, "website");
    set("colors", site.colors, "website");
    if (!linkedin && site.linkedin) set("linkedin", site.linkedin, "website");
    if (!site.colors.length) p.notes.push("Your site didn't show clear brand colours, so pick them below.");
  }
  if (companyNumber && !company) p.notes.push("I couldn't find that company number at Companies House.");
  if (company) {
    const { locality, ...rest } = company;
    p.company = rest;
    src.company = "companies_house";
    set("name", company.legalName.replace(/\s+(LIMITED|LTD\.?)$/i, "").replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()), "companies_house");
    set("location", locality, "companies_house");
    if (company.officers.length) set("team", company.officers.join(", "), "companies_house");
  }
  if (linkedin) p.notes.push("LinkedIn doesn't let other apps read its pages, so paste your company's About section if you'd like me to use it.");

  let by: "ai" | "rules" = "rules";
  const gate = access.mode === "auth" ? await aiGate(access) : NextResponse.json({}, { status: 404 });
  if (!gate && (site || about.trim())) {
    const ai = await aiReadProfile({ site, about, companyName: company?.legalName ?? "", officers: company?.officers ?? [] });
    if (access.mode === "auth") await logAi(access, "profile", !!ai);
    if (ai) {
      by = "ai";
      const from: FactSource = site ? "website" : "linkedin";
      // A brand name from the site beats the legal name; Companies House keeps the legal facts.
      set("name", ai.name, from);
      for (const k of ["oneLiner", "customer", "problem", "description", "traction", "sector", "stageGuess"] as const) set(k, ai[k], from);
      if (!p.team) set("team", ai.team, from);
      else if (ai.team && ai.team.length > p.team.length) set("team", ai.team, from);
      if (!p.location) set("location", ai.location, from);
    }
  }
  if (by === "rules" && site) {
    const r = rulesProfile(site);
    if (!p.name) set("name", r.name ?? "", "website");
    set("oneLiner", r.oneLiner ?? "", "website");
    set("description", r.description ?? "", "website");
  }
  if (!website && !companyNumber && !linkedin && !about.trim()) p.notes.push("Nothing to read yet. That's fine: tell me about it below and I'll take it from there.");

  p.sources = src;
  return NextResponse.json({ profile: p, by });
}
