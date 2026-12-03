import type { Bucket, BucketId, Briefing, ChecklistItem, Intake } from "./types";

export const BUCKETS: Record<BucketId, Bucket> = {
  seis_angels: {
    id: "seis_angels",
    name: "Angel investors (SEIS)",
    plainName: "People who back founders with their own money",
    summary:
      "Individuals, often former founders, who put £10k to £100k of their own money into very early companies. In the UK, SEIS lets them claim back up to half of it in income tax relief, which makes a yes much easier.",
  },
  grants: {
    id: "grants",
    name: "Grants",
    plainName: "Money you don't give shares away for",
    summary:
      "Government and innovation bodies pay for specific projects. You keep all of your company. The trade-off: you apply through a form, get scored against set criteria, and wait for their timeline.",
  },
  micro_vc: {
    id: "micro_vc",
    name: "Pre-seed funds",
    plainName: "Small professional funds that write first cheques",
    summary:
      "Small funds that invest other people's money in early companies. They move faster than big VCs, but they still need to believe you could become very large.",
  },
  revenue_first: {
    id: "revenue_first",
    name: "Revenue first",
    plainName: "Grow on customer money, borrow against sales",
    summary:
      "Grow on what customers pay you, plus pre-sales or revenue-based finance. You keep control, and if you raise later, you raise from a much stronger position.",
  },
};

const SECTOR_KEYWORDS: Record<string, string[]> = {
  climate: ["climate", "carbon", "energy", "solar", "battery", "net zero", "sustainab", "recycl", "emission", "green"],
  health: ["health", "physio", "dental", "pharma", "hospital", "gp ", "patient", "clinic", "nhs", "medical", "care", "wellbeing", "therapy", "mental", "fitness"],
  fintech: ["finance", "payment", "bank", "invoice", "lending", "accounting", "money", "pension", "insurance"],
  ai: [" ai", "ai ", "machine learning", "llm", "automation", "agent", "model", "data"],
  edtech: ["school", "student", "teacher", "learning", "education", "course", "tutor"],
  consumer: ["consumer", "shoppers", "fashion", "food", "beauty", "app for people", "parents", "families", "pets"],
  b2b_saas: ["saas", "software", "businesses", "teams", "dashboard", "platform", "small business", "smes", "b2b"],
  marketplace: ["marketplace", "connects", "booking", "freelancer", "two-sided", "buyers and sellers"],
  deeptech: ["robot", "hardware", "sensor", "biotech", "materials", "quantum", "semiconductor", "lab"],
  impact: ["social", "community", "charity", "inclusion", "underserved", "impact", "accessib"],
};

const GRANT_SECTORS = ["climate", "health", "deeptech", "impact", "ai", "edtech"];

export function detectSectors(text: string): string[] {
  const t = ` ${text.toLowerCase()} `;
  const tags = Object.entries(SECTOR_KEYWORDS)
    .filter(([, words]) => words.some((w) => t.includes(w)))
    .map(([tag]) => tag);
  return tags.length ? tags : ["generalist"];
}

const STAGE_LABEL: Record<string, string> = {
  idea: "at the idea stage",
  prototype: "at the prototype stage",
  live: "live with users",
  revenue: "already making money",
};

export const STAGE_SHORT: Record<string, string> = { idea: "Idea", prototype: "Prototype", live: "Live with users", revenue: "Making money" };

export function stageLabel(s: string) {
  return STAGE_LABEL[s] ?? "at an early stage";
}

export const STATUS_LABEL: Record<string, string> = {
  uk_ltd: "UK Ltd (registered)",
  sole_trader: "Sole trader",
  pre_inc: "Pre-incorporation",
  global: "Registered outside the UK",
};

/** Lower-case only the first letter, so acronyms like SEIS survive mid-sentence. */
export function lcFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function formatGBP(n: number) {
  if (n >= 1_000_000) return `£${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}m`;
  if (n >= 1000) return `£${Math.round(n / 1000)}k`;
  return `£${n}`;
}

function pickBuckets(intake: Intake, sectors: string[]): [BucketId, BucketId] {
  const grantFriendly = sectors.some((s) => ["climate", "health", "deeptech", "impact", "ai", "edtech"].includes(s));
  const { stage, status } = intake;

  if (stage === "revenue") {
    return status === "uk_ltd" || status === "global" ? ["revenue_first", "micro_vc"] : ["revenue_first", "grants"];
  }
  if (status === "sole_trader") return ["grants", "revenue_first"];
  if (status === "pre_inc") return stage === "idea" ? ["grants", "seis_angels"] : ["seis_angels", "grants"];
  if (stage === "idea") return grantFriendly ? ["grants", "seis_angels"] : ["seis_angels", "grants"];
  if (stage === "prototype") {
    if (grantFriendly) return ["grants", status === "global" ? "micro_vc" : "seis_angels"];
    return [status === "global" ? "micro_vc" : "seis_angels", "grants"];
  }
  // live with users
  return status === "global" ? ["micro_vc", "seis_angels"] : ["seis_angels", "micro_vc"];
}

function buildWhy(primary: BucketId, intake: Intake, sectors: string[]): string[] {
  const stage = stageLabel(intake.stage);
  const why: string[] = [];
  switch (primary) {
    case "seis_angels":
      why.push(`You're ${stage}. That is exactly where individual angels place bets: on the founder and the problem, before the numbers exist.`);
      why.push(`Your ask of ${formatGBP(intake.ask)} fits a single angel cheque or a small group of 2–4 angels, so you don't need a fund to say yes.`);
      if (intake.status === "uk_ltd") why.push("As a UK Ltd you can offer SEIS tax relief. Angels get up to 50% of their money back as income tax relief, which makes 'yes' much easier.");
      if (intake.status === "pre_inc") why.push("You'll need to register a UK Ltd before anyone can invest, so treat that as step one.");
      break;
    case "grants":
      why.push(`Because you're ${stage}, giving away shares is expensive: you'd sell a big slice for little money. Grants let you de-risk the idea without that cost.`);
      if (sectors.some((s) => GRANT_SECTORS.includes(s)))
        why.push(`What you're building touches ${sectors.filter((s) => GRANT_SECTORS.includes(s)).join(" and ").replace(/_/g, " ")}, which innovation bodies actively fund.`);
      if (intake.status === "sole_trader") why.push("As a sole trader, investors can't buy shares in you. Grants (and later, a Ltd company) are the realistic route.");
      why.push("Grant money also makes later investors more confident: someone independent has already checked your plan.");
      break;
    case "micro_vc":
      why.push(`You're ${stage}, which gives a small fund something concrete to judge: real usage, not just a slide.`);
      why.push("Micro-VCs can lead a round and bring follow-on money, which matters once you need more than one or two angels.");
      break;
    case "revenue_first":
      why.push("You're already making money. That is your strongest card: every pound from customers is funding you don't have to give equity for.");
      why.push("Revenue-based finance and pre-sales let you grow now. Raising equity later, with better numbers, means giving away far less.");
      break;
  }
  if (intake.spend.trim()) {
    why.push(`Your first spend ("${intake.spend.trim().slice(0, 90)}${intake.spend.length > 90 ? "…" : ""}") gives backers a clear picture of what their money does. Keep it that concrete.`);
  }
  return why;
}

function buildChecklist(intake: Intake, primary: BucketId): ChecklistItem[] {
  const text = intake.building.toLowerCase();
  const items: ChecklistItem[] = [
    {
      id: "one_liner",
      label: "A one-sentence description a stranger understands",
      why: "Backers decide in seconds whether to keep reading.",
      have: intake.building.trim().split(/\s+/).length >= 8,
    },
    {
      id: "customer",
      label: "A named customer or user group",
      why: "'Everyone' is not a customer. Name who pays.",
      have: /( for | who | pays| users| customers| businesses| teams| people| parents| students)/.test(` ${text} `),
    },
    {
      id: "evidence",
      label: "Proof people want it (users, waitlist, letters of intent)",
      why: "Evidence beats opinion in every pitch.",
      have: intake.stage === "live" || intake.stage === "revenue",
    },
    {
      id: "revenue",
      label: "Paying customers or revenue",
      why: "Revenue is the strongest signal at any stage.",
      have: intake.stage === "revenue",
    },
    {
      id: "use_of_funds",
      label: "A clear first-spend plan for the money",
      why: "Shows you'll turn cash into progress, not burn it.",
      have: intake.spend.trim().length > 15,
    },
    {
      id: "company",
      label: primary === "grants" ? "An eligible legal entity (usually a UK Ltd)" : "A registered company that can issue shares",
      why: "Investors buy shares in a company; most grants pay companies.",
      have: intake.status === "uk_ltd" || intake.status === "global",
    },
  ];
  if (primary === "seis_angels" || intake.status === "uk_ltd") {
    items.push({
      id: "seis",
      label: "SEIS Advance Assurance from HMRC",
      why: "Lets UK angels see their tax relief is pre-approved. Many won't invest without it.",
      have: false,
    });
  }
  if (primary === "grants") {
    items.push({
      id: "project_plan",
      label: "A 6–12 month project plan with milestones",
      why: "Grant assessors fund projects, not companies. They score the plan.",
      have: false,
    });
  }
  items.push(
    { id: "deck", label: "A short pitch deck (10 slides)", why: "The standard thing investors ask for after a 'yes, tell me more'.", have: false },
    { id: "cap_table", label: "A simple cap table (who owns what)", why: "Backers need to see the ownership is clean.", have: intake.status === "uk_ltd" && intake.stage !== "idea" },
    { id: "target_list", label: "A shortlist of 2–5 right-fit backers", why: "Ten targeted asks beat two hundred generic ones.", have: false },
  );
  return items;
}

export function buildBriefing(intake: Intake): Briefing {
  const sectors = detectSectors(intake.building);
  const [primary, secondary] = pickBuckets(intake, sectors);
  const p = BUCKETS[primary];
  const notYet =
    primary === "revenue_first"
      ? "Don't rush to big VCs yet. Raise equity when your revenue makes the story obvious."
      : primary === "grants"
        ? "Don't pitch large VCs yet: at this stage they will mostly say 'come back later', and that costs you time."
        : primary === "micro_vc"
          ? "Skip Series A funds for now. They want much bigger numbers than you need to show today."
          : "Skip big VC funds for now. Their minimum cheques are bigger than what you need, and they want more traction.";

  const nextSteps = [
    intake.status === "pre_inc" ? "Register a UK Ltd at Companies House (it takes about a day and costs £100 online)." : null,
    intake.status === "uk_ltd" && primary !== "revenue_first" ? "Apply for SEIS Advance Assurance with HMRC (allow 4–8 weeks)." : null,
    "Close the gaps in 'Still to do' below, starting at the top.",
    `Find your 2–5 best-fit ${primary === "grants" ? "grants and angels" : "backers"} in Who fits.`,
    "Fill in your pitch pack, then send from Outreach.",
  ].filter(Boolean) as string[];

  return {
    primary,
    secondary,
    headline: `Right now, your best route is ${lcFirst(p.name)}, with ${lcFirst(BUCKETS[secondary].name)} as a strong second.`,
    why: buildWhy(primary, intake, sectors),
    notYet,
    nextSteps,
    checklist: buildChecklist(intake, primary),
    sectorTags: sectors,
  };
}
