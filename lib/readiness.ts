import { canTakeEquity, regionOf } from "./briefing";
import { isEveryday } from "./native";
import type { Workspace } from "./types";

/**
 * The "What funders check" list: the known things that raise a founder's odds, grouped like an audit.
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
  story: { name: "Explaining your business", blurb: "What your business does, who it's for, and what you'd spend the funding on." },
  proof: { name: "Evidence", blurb: "Signs that people want your product, and that your team can deliver it." },
  basics: { name: "Company paperwork", blurb: "The documents investors and grant bodies need to see before they can say yes." },
  reach: { name: "Being easy to find", blurb: "A website and LinkedIn page for funders to look at, and a shortlist of funders to contact." },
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
  // Shops, farms, kitchens and salons are checked on their sales and paperwork, not on startup things like a waiting list.
  const everyday = isEveryday(i);
  // Someone who isn't looking for an investor doesn't need shares, only a business that is registered.
  const nameIsEnough = everyday && !wantsEquity;

  const steps: (Omit<ReadinessStep, "basis" | "done"> & { auto: boolean })[] = [];
  const add = (s: Omit<ReadinessStep, "basis" | "done">, auto: boolean) => steps.push({ ...s, auto });

  /* Explaining your business */
  add(
    {
      id: "one_liner",
      group: "story",
      label: "A one-sentence description of your business",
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
      label: "A clear description of your customer",
      why: "Funders want to know exactly who pays you. \"Everyone\" is too vague.",
      how: ["Name the person or business who pays, not just who uses it.", "Add one detail that makes them real: their size, where they are, what they use today."],
      time: "5 minutes",
      when: "now",
      actions: [{ kind: "help", task: "one_liner", label: "Help me describe them" }],
    },
    !!p?.customer.trim() || / (for|who|pays|users|customers|businesses|teams|people|parents|students|owners|operators|clinics|companies) /i.test(` ${i.building} `),
  );
  add(
    {
      id: "use_of_funds",
      group: "story",
      label: "A clear plan for spending the funding",
      why: "Funders want to know what their money will pay for. Grant forms give marks for this answer.",
      how: ["Split the amount into 2 to 4 things you'd spend it on, with rough figures.", everyday ? "Say what each one gets you, with a number: \"2 sewing machines, so I can make 40 more pieces a week\"." : "Say what each one achieves, with a number: \"2 hires for 6 months\", \"pilot with 10 operators\"."],
      time: "10 minutes",
      when: "now",
      actions: [{ kind: "help", task: "use_of_funds", label: "Draft my spending plan" }],
    },
    i.spend.trim().length > 15 && /\d/.test(i.spend),
  );
  add(
    {
      id: "deck",
      group: "story",
      label: nameIsEnough ? "A one-page summary of your business" : "A short pitch deck and one-page summary",
      why: nameIsEnough ? "Lenders and grant bodies often ask for a short business plan. This page gives them the main points." : "Most investors ask for these as soon as they're interested.",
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
      label: "Proof that people want your product",
      why: everyday ? "Funders trust evidence more than claims. Regular customers and good reviews are strong proof." : "Funders trust evidence more than claims. A waiting list or three letters of support is enough to start.",
      how: everyday ? [
        "Count your orders or customers in a normal week, and how many come back.",
        "Ask three happy customers for a short review or voice note, and ask if you may share it.",
        "Put the number in your description: \"60 orders a month, and half are from people who bought before\".",
      ] : [
        "Pick the cheapest proof you can get in two weeks: a waitlist, pre-orders, or letters of intent from future customers.",
        "Ask 10 likely customers directly. Write down what they say, word for word.",
        "Put the number in your one-liner and deck: \"40 operators on the waitlist\".",
      ],
      time: everyday ? "About an hour" : "1 to 2 weeks",
      when: "now",
      actions: [{ kind: "help", task: "demand_proof", label: "Write the messages for me" }],
    },
    i.stage === "live" || i.stage === "revenue" || !!p?.traction.trim() || !!f?.traction.trim(),
  );
  add(
    {
      id: "team",
      group: "proof",
      label: "A short explanation of why your team can do this",
      why: "At an early stage, funders decide mostly on the people. They want to know what experience makes you able to do this.",
      how: ["One line per founder: the most relevant thing you've done before.", `Name any gap (for example ${everyday ? "nobody who keeps the accounts" : "no technical co-founder"}) and how you're covering it.`],
      time: "10 minutes",
      when: "now",
      actions: [{ kind: "goto", href: "/workspace/why-you", label: "Write why investors should choose you" }],
    },
    !!p?.team.trim() || !!f?.team.trim(),
  );
  if (i.stage === "revenue" || i.stage === "live")
    add(
      {
        id: "revenue",
        group: "proof",
        label: "Paying customers or revenue",
        why: "Sales show funders that people will pay for your product.",
        how: everyday ? ["Make your first sales, even small ones, to people outside your family and friends.", "Write down each sale, and note who comes back."] : ["Charge your earliest users, even a small amount.", "Track monthly revenue and how many customers come back."],
        time: "Ongoing",
        when: "now",
        actions: [],
      },
      i.stage === "revenue",
    );

  /* Company basics */
  if (everyday && i.stage !== "idea") {
    add(
      {
        id: "sales_records",
        group: "basics",
        label: "Written records of your sales and costs",
        why: "Lenders and grant bodies want to see money coming in and going out. Without records, a good business can look like a risky one.",
        how: ["Write down every sale and every cost, each day. A notebook, a spreadsheet or a free app all work.", "Add up each month: what came in, what went out and what was left.", "Aim for the last six months. Start today if you have nothing yet."],
        time: "10 minutes a day",
        when: "now",
        actions: [],
      },
      false,
    );
    add(
      {
        id: "business_bank",
        group: "basics",
        label: "A bank account in the business's name",
        why: "Most funders pay into a business account, and its statements prove your sales.",
        how: ["Ask your bank what it needs. It is usually your ID and your registration papers.", "Ask customers to pay into it, and pay in the cash you take."],
        time: "A day or two",
        when: "now",
        actions: [],
      },
      false,
    );
  }
  add(
    {
      id: "company",
      group: "basics",
      label: nameIsEnough ? "A registered business" : region === "uk" ? "A registered Ltd company" : "A registered company that can issue shares",
      why: nameIsEnough
        ? "Many grants and lenders only pay a business that is registered. You don't need a limited company unless you want to sell a share to an investor."
        : wantsEquity
        ? "Investors buy shares, so they need a company to buy into. Many grants also pay companies, not individuals."
        : "Many grants pay companies, not individuals. You'll need one before any investor can come in.",
      how: nameIsEnough
        ? region === "uk"
          ? ["Register as a sole trader with HMRC. It's free and done online.", "Keep the letter with your tax reference. Funders may ask for it."]
          : region === "nigeria"
            ? ["Reserve your business name on the CAC website.", "Register it as a business name. You can do it yourself or pay an agent.", "Keep the certificate. Funders will ask for a copy."]
            : ["Find the office that registers businesses in your country, often called the business or company registry.", "Register your business name. This is usually cheaper and quicker than a limited company.", "Keep the certificate. Funders will ask for a copy."]
        : region === "uk"
          ? ["Pick a name and check it's free on Companies House.", "Register online: you need a registered address, at least one director, and the £100 fee.", "You'll usually get your company number within a day."]
          : region === "us"
            ? ["Most investor-backed US startups are Delaware C-corps.", "Register through a formation service or your state's website.", "Get an EIN from the IRS (free) so you can open a bank account."]
            : region === "nigeria"
              ? ["Reserve your name on the CAC portal.", "Register a private company limited by shares.", "Get your certificate and TIN so you can open a business bank account."]
              : ["Register a company limited by shares in your country.", "Check investors in your target country can invest in it."],
      time: region === "uk" ? (nameIsEnough ? "About 15 minutes" : "About 15 minutes, approved in a day") : "A few hours to a few days",
      when: "now",
      actions: [
        {
          kind: "link",
          href:
            region === "uk" && nameIsEnough
              ? "https://www.gov.uk/set-up-sole-trader"
              : region === "uk"
              ? "https://www.gov.uk/limited-company-formation/register-your-company"
              : region === "us"
                ? "https://www.sba.gov/business-guide/launch-your-business/register-your-business"
                : region === "nigeria"
                  ? "https://www.cac.gov.ng/"
                  : `https://www.google.com/search?q=${nameIsEnough ? "register+a+business+name" : "register+a+private+limited+company"}`,
          label: region === "uk" ? "Register on GOV.UK" : region === "us" ? "SBA guide" : region === "nigeria" ? "Go to CAC" : "How to register",
        },
      ],
    },
    company || (nameIsEnough && i.status === "sole_trader"),
  );
  if (region === "uk" && (wantsEquity || (i.status === "uk_ltd" && !everyday)))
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
        label: "A simple cap table (a list of who owns which shares)",
        why: "Investors check who owns shares already, and that the founders still own most of the company.",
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
      label: everyday ? "A page online where people can see your business" : "A simple website",
      why: "Funders look you up online before they reply. A clear page shows them you're a real business.",
      how: everyday ? ["An Instagram or Facebook page, a WhatsApp Business catalogue or a one-page website all work.", "Show photos of your work, what you sell, where you are and how to reach you.", "Add the link to your FundPatnr profile, so I can tick this off."] : ["One page is enough: your one-liner, who it's for, a way to sign up or get in touch.", "Free builders like Carrd or Framer take an afternoon."],
      time: "An afternoon",
      when: "now",
      actions: [],
    },
    !!p?.website,
  );
  if (!nameIsEnough) add(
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
      label: "A shortlist of funders that match your business",
      why: "You'll get more replies from a few funders that match your business than from a long general list.",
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
