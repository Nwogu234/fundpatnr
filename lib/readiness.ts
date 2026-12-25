import { canTakeEquity, regionOf } from "./briefing";
import type { Workspace } from "./types";

/**
 * The readiness path: the known things that raise a founder's odds, grouped like an audit.
 * Nothing here guarantees money, the same way SEO can't guarantee the top spot, but each
 * step is something backers check. Steps tick themselves from what FundPatnr already knows.
 */

export type HelpTask = "one_liner" | "use_of_funds" | "project_plan" | "seis_pack" | "demand_proof" | "cap_table" | "team_story";

export type StepAction =
  | { kind: "help"; task: HelpTask; label: string }
  | { kind: "goto"; href: string; label: string }
  | { kind: "link"; href: string; label: string };

export type GroupId = "story" | "proof" | "basics" | "reach";

export const GROUPS: Record<GroupId, { name: string; blurb: string }> = {
  story: { name: "Your story", blurb: "Can a stranger get what you do, for whom, and what the money is for?" },
  proof: { name: "Proof", blurb: "Evidence that people want it and that you're the team to build it." },
  basics: { name: "Company basics", blurb: "The paperwork investors and grant bodies check before they can say yes." },
  reach: { name: "Getting seen", blurb: "Being findable, and asking the right people in the right order." },
};

export interface ReadinessStep {
  id: string;
  group: GroupId;
  label: string;
  why: string; // why backers care
  how: string[]; // what to do, in order
  time: string; // rough time it takes
  done: boolean;
  /** How we know: found automatically, ticked by the founder, or not yet. */
  basis: "found" | "founder" | "open";
  /** "later" steps only matter once an earlier step is done (no point in SEIS before a company). */
  when: "now" | "later";
  blockedBy?: string;
  actions: StepAction[];
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function buildReadiness(ws: Workspace): ReadinessStep[] {
  const i = ws.intake;
  const p = ws.profile;
  const f = ws.pitchFacts;
  const b = ws.briefing;
  const region = regionOf(i);
  const company = canTakeEquity(i.status) || !!p?.company.number;
  const routes = b ? [b.primary, b.secondary] : [];
  const wantsGrants = routes.includes("grants");
  const wantsEquity = routes.includes("seis_angels") || routes.includes("micro_vc");
  const oneLiner = p?.oneLiner || i.building;

  const steps: (Omit<ReadinessStep, "basis" | "done"> & { auto: boolean })[] = [];
  const add = (s: Omit<ReadinessStep, "basis" | "done">, auto: boolean) => steps.push({ ...s, auto });

  /* Your story */
  add(
    {
      id: "one_liner",
      group: "story",
      label: "A one-sentence description a stranger understands",
      why: "Backers decide in seconds whether to keep reading. This sentence opens every email, form and deck.",
      how: ["Say what it is, who it's for, and what changes for them.", "Read it to someone outside your industry. If they ask \"so what is it?\", simplify."],
      time: "5 minutes",
      when: "now",
      actions: [{ kind: "help", task: "one_liner", label: "Write it for me" }],
    },
    words(oneLiner) >= 5,
  );
  add(
    {
      id: "customer",
      group: "story",
      label: "A named customer",
      why: "\"Everyone\" is not a customer. Backers want to picture exactly who pays.",
      how: ["Name the person or business who pays, not just who uses it.", "Add one detail that makes them real: their size, where they are, what they use today."],
      time: "5 minutes",
      when: "now",
      actions: [{ kind: "help", task: "one_liner", label: "Help me name them" }],
    },
    !!p?.customer.trim() || / (for|who|pays|users|customers|businesses|teams|people|parents|students|owners|operators|clinics|companies) /i.test(` ${i.building} `),
  );
  add(
    {
      id: "use_of_funds",
      group: "story",
      label: "A clear plan for the money",
      why: "Shows you'll turn cash into progress, not burn it. Grant forms score this directly.",
      how: ["Split the amount into 2 to 4 buckets with rough figures.", "Say what each bucket achieves, with a number: \"2 hires for 6 months\", \"pilot with 10 operators\"."],
      time: "10 minutes",
      when: "now",
      actions: [{ kind: "help", task: "use_of_funds", label: "Draft my plan" }],
    },
    i.spend.trim().length > 15 && /\d/.test(i.spend),
  );
  add(
    {
      id: "deck",
      group: "story",
      label: "A short pitch deck and one-page summary",
      why: "The standard things backers ask for after \"yes, tell me more\".",
      how: ["Answer a few questions in Pitch pack.", "FundPatnr writes the deck and the one-pager from your profile. You check them."],
      time: "20 minutes",
      when: "now",
      actions: [{ kind: "goto", href: "/workspace/pitch", label: "Open Pitch pack" }],
    },
    !!ws.slides?.some((s) => s.by === "ai") || ws.summary?.by === "ai",
  );

  /* Proof */
  add(
    {
      id: "evidence",
      group: "proof",
      label: "Proof people want it",
      why: "Evidence beats opinion in every pitch. Even a waitlist or three letters of support changes the conversation.",
      how: [
        "Pick the cheapest proof you can get in two weeks: a waitlist, pre-orders, or letters of intent from future customers.",
        "Ask 10 likely customers directly. Write down what they say, word for word.",
        "Put the number in your one-liner and deck: \"40 operators on the waitlist\".",
      ],
      time: "1 to 2 weeks",
      when: "now",
      actions: [{ kind: "help", task: "demand_proof", label: "Write the ask for me" }],
    },
    i.stage === "live" || i.stage === "revenue" || !!p?.traction.trim() || !!f?.traction.trim(),
  );
  add(
    {
      id: "team",
      group: "proof",
      label: "Why you're the team to build it",
      why: "Early backers mostly bet on people. They want to know why you, specifically, will win.",
      how: ["One line per founder: the most relevant thing you've done before.", "Name any gap (for example no technical co-founder) and how you're covering it."],
      time: "10 minutes",
      when: "now",
      actions: [{ kind: "help", task: "team_story", label: "Help me write it" }],
    },
    !!p?.team.trim() || !!f?.team.trim(),
  );
  if (i.stage === "revenue" || i.stage === "live")
    add(
      {
        id: "revenue",
        group: "proof",
        label: "Paying customers or revenue",
        why: "Revenue is the strongest signal at any stage. It answers \"will anyone pay?\" for good.",
        how: ["Charge your earliest users, even a small amount.", "Track monthly revenue and how many customers come back."],
        time: "Ongoing",
        when: "now",
        actions: [],
      },
      i.stage === "revenue",
    );

  /* Company basics */
  add(
    {
      id: "company",
      group: "basics",
      label: region === "uk" ? "A registered Ltd company" : "A registered company that can issue shares",
      why: wantsEquity
        ? "Investors buy shares, so they need a company to buy into. Many grants also pay companies, not individuals."
        : "Many grants pay companies, not individuals. You'll need one before any investor can come in.",
      how:
        region === "uk"
          ? ["Pick a name and check it's free on Companies House.", "Register online: you need a registered address, at least one director, and the £100 fee.", "You'll usually get your company number within a day."]
          : region === "us"
            ? ["Most investor-backed US startups are Delaware C-corps.", "Register through a formation service or your state's website.", "Get an EIN from the IRS (free) so you can open a bank account."]
            : region === "nigeria"
              ? ["Reserve your name on the CAC portal.", "Register a private company limited by shares.", "Get your certificate and TIN so you can open a business bank account."]
              : ["Register a company limited by shares in your country.", "Check investors in your target country can invest in it."],
      time: region === "uk" ? "About 15 minutes, approved in a day" : "A few hours to a few days",
      when: "now",
      actions: [
        {
          kind: "link",
          href:
            region === "uk"
              ? "https://www.gov.uk/limited-company-formation/register-your-company"
              : region === "us"
                ? "https://www.sba.gov/business-guide/launch-your-business/register-your-business"
                : region === "nigeria"
                  ? "https://www.cac.gov.ng/"
                  : "https://www.google.com/search?q=register+a+private+limited+company",
          label: region === "uk" ? "Register on GOV.UK" : region === "us" ? "SBA guide" : region === "nigeria" ? "Go to CAC" : "How to register",
        },
      ],
    },
    company,
  );
  if (region === "uk" && (wantsEquity || i.status === "uk_ltd"))
    add(
      {
        id: "seis",
        group: "basics",
        label: "SEIS advance assurance from HMRC",
        why: "It tells angels up front that they can claim back up to half their investment in tax relief. Many UK angels won't invest without it.",
        how: [
          "Get your documents together: a short business plan, your latest accounts (or a forecast), and your articles of association.",
          "Name at least one likely investor, or explain who you'll approach.",
          "Apply online with HMRC. It's free, and replies usually take a few weeks.",
        ],
        time: "About an hour to apply, then a few weeks' wait",
        when: company ? "now" : "later",
        blockedBy: company ? undefined : "company",
        actions: [
          { kind: "help", task: "seis_pack", label: "Draft my application" },
          { kind: "link", href: "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance", label: "Apply on GOV.UK" },
        ],
      },
      false,
    );
  if (wantsEquity)
    add(
      {
        id: "cap_table",
        group: "basics",
        label: "A simple cap table (who owns what)",
        why: "Backers need to see the ownership is clean and that founders still own most of it.",
        how: ["List everyone who owns shares, how many, and what percentage.", "Include any promises of shares (advisers, early staff) even if not issued yet."],
        time: "20 minutes",
        when: company ? "now" : "later",
        blockedBy: company ? undefined : "company",
        actions: [{ kind: "help", task: "cap_table", label: "Start it for me" }],
      },
      false,
    );
  if (wantsGrants)
    add(
      {
        id: "project_plan",
        group: "basics",
        label: "A 6 to 12 month project plan with milestones",
        why: "Grant assessors fund projects, not companies. They score the plan, the milestones and the budget.",
        how: ["Break the work into 3 to 5 milestones, each with a date and a result you can show.", "Put a cost against each one. It should add up to your ask."],
        time: "30 minutes",
        when: "now",
        actions: [{ kind: "help", task: "project_plan", label: "Draft my plan" }],
      },
      false,
    );

  /* Getting seen */
  add(
    {
      id: "website",
      group: "reach",
      label: "A simple website",
      why: "The first thing a backer does is look you up. A clear page makes you look real.",
      how: ["One page is enough: your one-liner, who it's for, a way to sign up or get in touch.", "Free builders like Carrd or Framer take an afternoon."],
      time: "An afternoon",
      when: "now",
      actions: [],
    },
    !!p?.website,
  );
  add(
    {
      id: "linkedin",
      group: "reach",
      label: "A company LinkedIn page",
      why: "Angels check LinkedIn to see who you are and who you know in common. Warm intros start there.",
      how: ["Create the page from your own profile.", "Add your logo, your one-liner and a link to your site."],
      time: "15 minutes",
      when: "now",
      actions: [{ kind: "link", href: "https://www.linkedin.com/company/setup/new/", label: "Create on LinkedIn" }],
    },
    !!p?.linkedin,
  );
  add(
    {
      id: "target_list",
      group: "reach",
      label: "A shortlist of right-fit backers",
      why: "Ten targeted asks beat two hundred generic ones. Fit matters more than volume.",
      how: ["Open Funding matches and pick the 3 to 5 best matches.", "For an investor, tap Write to them. For a grant or programme, tap Apply with me."],
      time: "15 minutes",
      when: "now",
      actions: [{ kind: "goto", href: "/workspace/scout", label: "See my funding matches" }],
    },
    new Set([...ws.outreach.map((o) => o.targetId), ...(ws.applications ?? []).map((a) => a.targetId ?? a.id)]).size >= 2,
  );

  return steps.map(({ auto, ...s }) => {
    const override = ws.checklistOverrides[s.id];
    const done = override ?? auto;
    return { ...s, done, basis: !done ? "open" : override === true && !auto ? "founder" : "found" } as ReadinessStep;
  });
}

/** The single best next move: the first open step that isn't waiting on another one. */
export function nextBestStep(steps: ReadinessStep[]): ReadinessStep | null {
  const order: GroupId[] = ["story", "basics", "proof", "reach"];
  const open = steps.filter((s) => !s.done && s.when === "now");
  return open.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))[0] ?? null;
}
