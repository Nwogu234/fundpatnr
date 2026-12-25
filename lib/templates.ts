import { BUCKETS, lcFirst, stageWords } from "./briefing";
import { askText, isEveryday, statusLabel } from "./native";
import type { Briefing, Intake, InvestorSummary, Slide, Target } from "./types";

/** Lower-case a leading article/verb so a sentence can be embedded mid-sentence ("A booking app" → "a booking app"). */
function inline(text: string, articlesOnly = false) {
  return (articlesOnly ? /^(A|An|The)\s/ : /^(A|An|The)\s|^[A-Z][a-z]+\s/).test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function ctx(intake: Intake) {
  const company = intake.companyName.trim() || "[Company name]";
  const founder = intake.founderName.trim() || "[Your name]";
  const firstName = founder.split(" ")[0];
  const building = inline(intake.building.trim().replace(/\.$/, ""), true) || "[what you're building, and who pays]";
  const spend = inline(intake.spend.trim().replace(/\.$/, "")) || "[what the first money pays for]";
  const ask = askText({ ...intake, ask: intake.ask || 50000 });
  const everyday = isEveryday(intake);
  const stage = intake.stage ? stageWords(intake) : "early";
  const location = intake.location.trim() || "[your town and country]";
  const traction =
    intake.stage === "revenue"
      ? everyday ? "[sales in a normal month, and how many customers come back]" : "[£X monthly revenue, growing Y% month on month]"
      : intake.stage === "live"
        ? everyday ? "[number of customers so far, and one line on what they say]" : "[N active users / N on the waitlist, and one line on what they say]"
        : intake.stage === "prototype"
          ? `[How many people have tried ${everyday ? "it" : "the prototype"}, and the best thing one of them said]`
          : "[N customer conversations; the most common pain you heard]";
  // A one-liner pulled from a website often starts with the name already ("SkyHire lets crews…").
  const named = company !== "[Company name]" && building.toLowerCase().startsWith(company.toLowerCase());
  const pitch = named ? building : `${company} is ${building}`;
  return { company, founder, firstName, building, pitch, spend, ask, stage, location, traction };
}

/** "Hi Priya" for a person, "Hi Seedcamp team" for a fund or network. */
function greetingName(t?: Target) {
  if (!t) return "[First name]";
  const group = t.kind !== "angel" || t.category === "angel_network" || /\b(angels?|ventures?|capital|funds?|syndicate|forum|group|network|partners|club|investments?)\b/i.test(t.name);
  if (group) return `${t.name} team`;
  return t.name.replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, "").split(" ")[0];
}

export interface TemplateDef {
  id: string;
  category: "Cold email" | "LinkedIn DM" | "Investor memo" | "Grant" | "Follow-up";
  title: string;
  whenToUse: string;
  render: (intake: Intake, briefing: Briefing | null, target?: Target) => string;
}

export const TEMPLATES: TemplateDef[] = [
  {
    id: "email-problem-first",
    category: "Cold email",
    title: "First email to an investor",
    whenToUse: "Use this for most first emails. It says what you do and asks for a 20-minute call.",
    render: (i, _b, t) => {
      const c = ctx(i);
      const who = greetingName(t);
      return `Subject: ${c.company}: ${c.building.split(" ").slice(0, 7).join(" ")}…

Hi ${who},

${t?.org.includes(" · ") ? `I'm reaching out because your focus as ${/^[aeiou]/i.test(t.org) ? "an" : "a"} ${t.org.split(" · ")[0].toLowerCase()} lines up closely with what we're building.` : "[Say in one line why you chose this investor.]"}

${c.pitch}. We're ${c.stage}: ${c.traction}.

We're raising ${c.ask} to ${c.spend}.

Would you be open to a 20-minute call next week? Happy to send a one-page memo first if that's easier.

Thanks,
${c.founder}`;
    },
  },
  {
    id: "email-traction-hook",
    category: "Cold email",
    title: "First email that opens with your results",
    whenToUse: "Use this if you have a good number to share, such as users, sales or a trial.",
    render: (i, _b, t) => {
      const c = ctx(i);
      return `Subject: [your strongest number] | ${c.company}

Hi ${greetingName(t)},

Quick one: ${c.traction}.

${c.pitch}. The next ${c.ask} lets us ${c.spend}, which gets us to [the next milestone] by [month].

${t ? `Given your focus (${t.org.toLowerCase()}), I think you'd see this faster than most.` : "[Why you think they'd get it.]"}

Worth a short call?

${c.firstName}`;
    },
  },
  {
    id: "linkedin-opener",
    category: "LinkedIn DM",
    title: "LinkedIn connection note (under 300 characters)",
    whenToUse: "Send this with a LinkedIn connection request. It introduces you and doesn't ask for money.",
    render: (i, _b, t) => {
      const c = ctx(i);
      return `Hi ${greetingName(t)}, I'm building ${c.company} (${c.building.slice(0, 80)}${c.building.length > 80 ? "…" : ""}). ${t ? "Your backing of first-time founders stood out." : "[One genuine line about them.]"} Would love to connect and share what we're learning.`;
    },
  },
  {
    id: "linkedin-followup",
    category: "LinkedIn DM",
    title: "LinkedIn message after they accept",
    whenToUse: "Send 1–2 days after they accept your connection.",
    render: (i) => {
      const c = ctx(i);
      return `Thanks for connecting! Short version: ${c.pitch}. We're ${c.stage} (${c.traction}).

We're raising ${c.ask} from a few hands-on angels. Can I send you a one-page summary? No deck-dump, promise.`;
    },
  },
  {
    id: "memo-one-page",
    category: "Investor memo",
    title: "1-page investor memo",
    whenToUse: "Send before any call. Many angels read this instead of a deck.",
    render: (i, b) => {
      const c = ctx(i);
      return `${c.company.toUpperCase()}: ONE-PAGE INVESTOR MEMO
Prepared with FundPatnr

WHAT WE DO
${c.pitch}.

THE PROBLEM
[Who has the problem, how often, and what it costs them today, in one or two sentences.]

WHERE WE ARE
Stage: ${c.stage.replace(/^at the /, "").replace(/ stage$/, "")}. ${c.traction}.
Company: ${statusLabel(i) || "[status]"}, based in ${c.location}.

WHY NOW
[What changed in the world that makes this possible or urgent now.]

THE ASK
Raising ${c.ask}${i.status === "uk_ltd" ? " (SEIS eligible, advance assurance [applied for / received])" : ""}.
First spend: ${c.spend}.
This gets us to: [the milestone that makes the next round easy].

TEAM
${c.founder}: [one line on why you are the person to build this].

FUNDING ROUTE
${b ? `${BUCKETS[b.primary].name}, then ${lcFirst(BUCKETS[b.secondary].name)}.` : "[Primary funding route]"}

CONTACT
${c.founder} · [email] · [phone]`;
    },
  },
  {
    id: "followup-nudge",
    category: "Follow-up",
    title: "Follow-up email after 7 days with no reply",
    whenToUse: "Send this once if they haven't answered in a week. Add one piece of news.",
    render: (i, _b, t) => {
      const c = ctx(i);
      return `Hi ${greetingName(t)},

Bumping this in case it got buried. One update since I wrote: [new user, pilot, hire or number].

Still keen to get 20 minutes if ${c.company} looks interesting. If it's not a fit, a quick "no" is genuinely helpful too.

${c.firstName}`;
    },
  },
  {
    id: "grant-summary",
    category: "Grant",
    title: "Grant project summary (public description)",
    whenToUse: "The short public summary most grant portals ask for first.",
    render: (i) => {
      const c = ctx(i);
      return `${c.company} will ${c.spend}, so that ${c.building.replace(/^(an?|the)\s/i, "our ")} can [measurable outcome].

The project runs for [6–12] months and will deliver [2–3 concrete outputs]. Success means [specific metric] by [date].`;
    },
  },
];

export function buildPitchSlides(intake: Intake, briefing: Briefing | null): Slide[] {
  const c = ctx(intake);
  const slides: Slide[] = [
    { title: "1. Title", headline: c.pitch, body: `${c.founder} · ${c.location}` },
    { title: "2. Problem", headline: "[Who] lose [what] because [why]", body: "[How often it happens]\n[What they do about it today]\n[Why that falls short]" },
    { title: "3. Solution", headline: `${c.pitch}`, body: "[How it works, in one line]\n[The moment users go 'oh, nice']" },
    { title: "4. Why now", headline: "[What changed that makes this possible now]", body: "[Technology, rule or habit that shifted]\n[Why that opens a window for us]" },
    { title: "5. Traction", headline: `We're ${c.stage}`, body: `${c.traction}\n[One customer quote]`, stat: { value: "[number]", label: "[what it measures]" } },
    { title: "6. Market", headline: "[Your first 1,000 customers, and what they spend today]", body: "[Who pays]\n[How many of them exist]\n[Start small and specific, not 'a £50bn market']" },
    { title: "7. Business model", headline: "[How you charge, in one line]", body: "[Price and who pays]\n[What one customer is worth over a year]" },
    { title: "8. Competition", headline: "[Your one honest edge]", body: "[Alternative 1, including 'do nothing' or spreadsheets]\n[Alternative 2]\n[Why customers switch to you]" },
    { title: "9. Team", headline: `${c.founder}: [why you're the right person]`, body: "[Co-founders or advisers]\n[Key first hire]" },
    {
      title: "10. The ask",
      headline: `Raising ${c.ask} to ${c.spend}`,
      body: [`First spend: ${c.spend}`, "Milestone it unlocks: [what's true in 12 months]", intake.status === "uk_ltd" ? "SEIS eligible: investors get up to 50% back in tax relief" : "", briefing ? `Route: ${BUCKETS[briefing.primary].name}` : ""]
        .filter(Boolean)
        .join("\n"),
      stat: { value: c.ask, label: "raising now" },
    },
  ];
  return slides.map((x) => ({ ...x, by: "rules" as const }));
}

/** The one-page investor summary, with the founder's details in and brackets for the rest. */
export function buildSummary(intake: Intake): InvestorSummary {
  const c = ctx(intake);
  return {
    tagline: `${c.pitch}.`,
    by: "rules",
    sections: [
      { title: "The problem", body: "[Who has the problem, how often it happens, and what it costs them today.]" },
      { title: "Our solution", body: `${c.pitch}. [How it works, and why it's better than what people do now.]` },
      { title: "Traction", body: `We're ${c.stage}: ${c.traction}.` },
      { title: "Market", body: "[Who pays, how many of them there are, and what they spend on this today.]" },
      { title: "Business model", body: "[How you charge: price, who pays, how often.]" },
      { title: "Team", body: `${c.founder}: [why you're the right person to build this].` },
      { title: "The ask", body: `We're raising ${c.ask} to ${c.spend}. That gets us to [the milestone that's true in 12 months].${intake.status === "uk_ltd" ? " The company can offer SEIS tax relief." : ""}` },
    ],
  };
}

export function buildGrantAnswers(intake: Intake): Slide[] {
  const c = ctx(intake);
  return [
    { title: "Need or challenge", body: `[Describe the problem in numbers.] Today, [who] struggles with [pain]. ${c.company} addresses this: ${c.building}.` },
    { title: "Approach and innovation", body: `Our approach is new because [what is genuinely different, technically or commercially]. We are ${c.stage}; this project takes us to [next technical milestone].` },
    { title: "Team and resources", body: `${c.founder} leads the project, bringing [relevant experience]. We will [hire / subcontract] [roles] to deliver [work packages].` },
    { title: "Market awareness", body: `Our first customers are [specific segment], of which there are [number] in ${/^\[/.test(c.location) ? "[your country]" : c.location}. They currently spend [amount] on [alternative]. We will reach them through [channel].` },
    { title: "Outcomes and impact", body: "By the end of the project we will have [outputs]. This creates [jobs / revenue / emissions saved / patients helped] within [timeframe]." },
    { title: "Project plan and risks", body: "Work package 1 (months 1–3): […]\nWork package 2 (months 4–8): […]\nWork package 3 (months 9–12): […]\nTop risk: [risk] → mitigation: [plan]." },
    { title: "Costs and value for money", body: `We are requesting ${c.ask}. The money goes on: ${c.spend}. Without the grant, this would [take X longer / not happen], because [reason].` },
  ];
}

/** The first message to an investor. Grants and programmes are drafted in Apply, not here. */
export function draftForTarget(intake: Intake, briefing: Briefing | null, t: Target): { subject: string; body: string } {
  if (t.channel === "Warm Intro / LinkedIn") {
    const tpl = TEMPLATES.find((x) => x.id === "linkedin-opener")!;
    return { subject: `LinkedIn note to ${t.name}`, body: tpl.render(intake, briefing, t) };
  }
  const tpl = TEMPLATES.find((x) => x.id === "email-problem-first")!;
  const raw = tpl.render(intake, briefing, t);
  const [first, ...rest] = raw.split("\n");
  return { subject: first.replace(/^Subject:\s*/, ""), body: rest.join("\n").trim() };
}

/** Placeholders still to fill, e.g. "[First name]". */
export function unfilled(text: string): string[] {
  return Array.from(new Set(text.match(/\[[^\]]{2,80}\]/g) ?? []));
}

/**
 * A plain opt-out line for cold emails. A backer who answers "no thanks" is
 * sorted as an opt-out and never written to again from FundPatnr.
 */
export const OPT_OUT_LINE = "P.S. If this isn't a fit, just reply \"no thanks\" and I won't follow up.";

export function withOptOut(body: string): string {
  if (/no thanks/i.test(body)) return body;
  return `${body.trimEnd()}\n\n${OPT_OUT_LINE}`;
}
