import { BUCKET_FOR, canStartNow, cleanPrefs, hasPrefs, listTypes } from "./prefs";
import { askText, countryOf, isEveryday } from "./native";
import type { Bucket, BucketId, Briefing, ChecklistItem, CompanyStatus, FundingPrefs, Insight, Intake, RouteStep } from "./types";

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
  accelerators: {
    id: "accelerators",
    name: "Accelerators",
    plainName: "Programmes of a few months with mentors, other founders and often some money",
    summary:
      "You apply, and if you get in you join a group of founders for a few months of coaching. Most give some money. Many take a small share of your company in return, and some take none.",
  },
  loans: {
    id: "loans",
    name: "Loans",
    plainName: "Money you pay back with interest",
    summary:
      "You borrow a fixed amount and pay it back each month with interest. It can come from a government small business fund, a cooperative, a microfinance bank, or a lender that pays for equipment. You keep all of your company, but you owe the repayments whether or not sales go well.",
  },
};

/**
 * Word-boundary patterns, so "AI-powered" and "GP." match but "said", "email"
 * or "labour" don't. A trailing \w* marks a stem ("sustainab" → "sustainable").
 */
const SECTOR_PATTERNS: Record<string, RegExp[]> = {
  climate: [/\bclimate\b/i, /\bcarbon\b/i, /\benergy\b/i, /\bsolar\b/i, /\batter(y|ies)\b/i, /\bnet[\s-]?zero\b/i, /\bsustainab\w*/i, /\brecycl\w*/i, /\bemissions?\b/i, /\bgreen\b/i],
  health: [/\bhealth\w*/i, /\bphysio\w*/i, /\bdental\b/i, /\bdentists?\b/i, /\bpharma\w*/i, /\bhospitals?\b/i, /\bgps?\b/i, /\bpatients?\b/i, /\bclinics?\b/i, /\bclinical\b/i, /\bnhs\b/i, /\bmedical\b/i, /\bcare\b/i, /\bcarers?\b/i, /\bwellbeing\b/i, /\btherap(y|ies|ists?)\b/i, /\bmental\b/i, /\bfitness\b/i],
  fintech: [/\bfinanc\w*/i, /\bpayments?\b/i, /\bbank\w*/i, /\binvoic\w*/i, /\blending\b/i, /\baccount(ing|ants?|ancy)\b/i, /\bmoney\b/i, /\bpensions?\b/i, /\binsur\w*/i, /\bfintech\b/i],
  // "\bai\b" matches "AI", "AI-powered" and "AI." but not "said" or "Shanghai".
  // Common AI compounds are listed explicitly so "OpenAI" and "GenAI" count too.
  ai: [/\bai\b/i, /\b(open|gen|agentic)ai\b/i, /\bmachine learning\b/i, /\bml\b/i, /\bllms?\b/i, /\bgpt\w*/i, /\bautomat\w*/i, /\bagents?\b/i, /\bmodels?\b/i, /\bdata\b/i, /\bcomputer vision\b/i, /\bchatbots?\b/i],
  edtech: [/\bschools?\b/i, /\bstudents?\b/i, /\bteachers?\b/i, /\blearning\b/i, /\beducation\w*/i, /\bcourses?\b/i, /\btutor\w*/i, /\bedtech\b/i],
  consumer: [/\bconsumers?\b/i, /\bshoppers?\b/i, /\bfashion\b/i, /\bfood\b/i, /\bbeauty\b/i, /\bapp for people\b/i, /\bparents\b/i, /\bfamil(y|ies)\b/i, /\bpets?\b/i],
  b2b_saas: [/\bsaas\b/i, /\bsoftware\b/i, /\bbusinesses\b/i, /\bteams\b/i, /\bdashboards?\b/i, /\bplatforms?\b/i, /\bsmall business\w*/i, /\bsmes?\b/i, /\bb2b\b/i],
  marketplace: [/\bmarketplaces?\b/i, /\bconnects\b/i, /\bbookings?\b/i, /\bfreelancers?\b/i, /\btwo[\s-]sided\b/i, /\bbuyers and sellers\b/i],
  deeptech: [/\brobot\w*/i, /\bhardware\b/i, /\bsensors?\b/i, /\bbiotech\w*/i, /\bmaterials\b/i, /\bquantum\b/i, /\bsemiconductors?\b/i, /\blabs?\b/i],
  food: [/\bfoods?\b/i, /\bdrinks?\b/i, /\bbeverages?\b/i, /\bbak(er|ery|eries|ing)\b/i, /\bcafes?\b/i, /\bcafés?\b/i, /\brestaurants?\b/i, /\bcatering\b/i, /\bkitchens?\b/i, /\bsnacks?\b/i, /\bsauces?\b/i, /\bmeals?\b/i, /\bbrew(ery|ing)\b/i],
  sport: [/\bsports?\b/i, /\bfootball\b/i, /\bcricket\b/i, /\bbasketball\b/i, /\btennis\b/i, /\bboxing\b/i, /\bathlet\w*/i, /\bgyms?\b/i, /\bfitness\b/i, /\byoga\b/i],
  farming: [/\bfarm\w*/i, /\bagri\w*/i, /\bcrops?\b/i, /\blivestock\b/i, /\bpoultry\b/i],
  creative: [/\bmusic\w*/i, /\bfilms?\b/i, /\bartists?\b/i, /\bcrafts?\b/i, /\bdesign studio\b/i, /\bphotograph\w*/i, /\bpublishing\b/i, /\btheatre\b/i, /\bdance\b/i],
  fashion_beauty: [/\bfashion\b/i, /\bcloth(es|ing)\b/i, /\bjewel\w*/i, /\bbeauty\b/i, /\bskincare\b/i, /\bsalons?\b/i, /\bhair\b/i, /\bcosmetics?\b/i],
  retail: [/\bretail\w*/i, /\bshops?\b/i, /\bmarket stalls?\b/i],
  travel: [/\btourism\b/i, /\btravel\b/i, /\bhotels?\b/i, /\bguest ?houses?\b/i, /\bhospitality\b/i],
  trades: [/\bconstruction\b/i, /\bbuilders?\b/i, /\bplumb\w*/i, /\belectricians?\b/i, /\bcarpent\w*/i, /\bcleaning\b/i, /\blandscap\w*/i],
  impact: [/\bsocial\b/i, /\bcommunit(y|ies)\b/i, /\bcharit(y|ies|able)\b/i, /\binclusi\w*/i, /\bunderserved\b/i, /\bimpact\b/i, /\baccessib\w*/i],
};

const GRANT_SECTORS = ["climate", "health", "deeptech", "impact", "ai", "edtech"];

export function detectSectors(text: string): string[] {
  const tags = Object.entries(SECTOR_PATTERNS)
    .filter(([, patterns]) => patterns.some((re) => re.test(text)))
    .map(([tag]) => tag);
  return tags.length ? tags : ["generalist"];
}

const STAGE_LABEL: Record<string, string> = {
  idea: "at the idea stage",
  prototype: "at the prototype stage",
  live: "live with users",
  revenue: "already making money",
};

export const STAGE_SHORT: Record<string, string> = { idea: "Just an idea", prototype: "Testing it", live: "Just opened", revenue: "Selling" };

/** The stage in words that suit the business, to follow "You're" or "We're". A tailor doesn't have a prototype or users. */
export function stageWords(i: Pick<Intake, "stage" | "building">) {
  if (isEveryday(i) && i.stage === "prototype") return "testing a first version";
  if (isEveryday(i) && i.stage === "live") return "open, with first customers";
  return stageLabel(i.stage);
}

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

/** Investors buy shares, so only a registered company can take their money today. */
export function canTakeEquity(status: CompanyStatus | "") {
  return status === "uk_ltd" || status === "global";
}

export type Region = "uk" | "us" | "nigeria" | "other";

/** Where the founder's money rules come from: their company's country first, then where they live. */
export function regionOf(intake: Pick<Intake, "status" | "location">): Region {
  if (intake.status === "uk_ltd") return "uk";
  const l = ` ${intake.location.toLowerCase()} `;
  if (/\b(uk|u\.k\.|united kingdom|england|scotland|wales|northern ireland|britain|london|manchester|birmingham|leeds|bristol|glasgow|edinburgh|liverpool|cardiff|belfast|sheffield|nottingham|newcastle)\b/.test(l)) return "uk";
  if (/\b(us|usa|u\.s\.|united states|america|new york|california|san francisco|texas|delaware|boston|chicago|seattle|austin)\b/.test(l)) return "us";
  if (countryOf(intake.location) === "NG") return "nigeria";
  return intake.status === "global" ? "other" : intake.location.trim() ? "other" : "uk";
}

/** Buckets that match what the founder asked for, split by whether they can start them today. */
export function likedBuckets(prefs: FundingPrefs, status: Intake["status"]): { now: BucketId[]; later: BucketId[] } {
  const company = canTakeEquity(status);
  const of = (now: boolean) => prefs.likes.filter((l) => canStartNow(l, company) === now).map((l) => BUCKET_FOR[l]);
  return { now: of(true), later: of(false) };
}

/**
 * The founder's preferences first, as far as they can start on them today; the recommendation for
 * their situation fills the gaps. Grants stay available as the second route even for a founder who'd
 * rather avoid them, because a grant takes nothing in return. Investors they don't want never appear.
 */
function pickBuckets(intake: Intake, sectors: string[]): [BucketId, BucketId] {
  const usual = pickUsualBuckets(intake, sectors);
  const prefs = cleanPrefs(intake.prefs);
  if (!hasPrefs(prefs)) return usual;
  const avoid = prefs.avoids.map((a) => BUCKET_FOR[a]);
  const company = canTakeEquity(intake.status);
  const startable = (b: BucketId) => company || (b !== "seis_angels" && b !== "micro_vc");
  const liked = likedBuckets(prefs, intake.status);
  // Among several likes, the one that suits their situation goes first.
  const order = (bs: BucketId[]) => [...usual.filter((b) => bs.includes(b)), ...bs.filter((b) => !usual.includes(b))];
  const others = [...usual, "grants" as const, "accelerators" as const, "revenue_first" as const].filter((b) => !avoid.includes(b));
  const primary = [...order(liked.now), ...others.filter(startable), "revenue_first" as const][0];
  const secondary = [...order(liked.now), ...order(liked.later), ...others.filter((b) => b !== "revenue_first"), "grants" as const, "revenue_first" as const].find((b) => b !== primary)!;
  return [primary, secondary];
}

function pickUsualBuckets(intake: Intake, sectors: string[]): [BucketId, BucketId] {
  const grantFriendly = sectors.some((s) => GRANT_SECTORS.includes(s));
  const { stage, status } = intake;

  // Shops, farms, kitchens and salons grow from sales. Investment funds almost never back them, so they
  // start with money that takes nothing, then a loan their sales can repay.
  if (isEveryday(intake)) return stage === "revenue" || stage === "live" ? ["grants", "loans"] : ["grants", "revenue_first"];
  if (stage === "revenue") {
    return canTakeEquity(status) ? ["revenue_first", "micro_vc"] : ["revenue_first", "grants"];
  }
  // Without a company nobody can buy shares yet, so the best route NOW is money that doesn't need one.
  // Angels come next, once the company (and, in the UK, SEIS) is in place.
  if (!canTakeEquity(status)) return ["grants", "seis_angels"];
  if (stage === "idea") return grantFriendly ? ["grants", "seis_angels"] : ["seis_angels", "grants"];
  if (stage === "prototype") {
    if (grantFriendly) return ["grants", status === "global" ? "micro_vc" : "seis_angels"];
    return [status === "global" ? "micro_vc" : "seis_angels", "grants"];
  }
  // live with users
  return status === "global" ? ["micro_vc", "seis_angels"] : ["seis_angels", "micro_vc"];
}

/** A plain name for a route in this founder's country. SEIS is UK-only, so elsewhere angels are just angels. */
export function routeName(id: BucketId, region: Region) {
  if (id === "seis_angels" && region !== "uk") return "Angel investors";
  return BUCKETS[id].name;
}

/**
 * The order to do things in. The point is sequence: what the founder can start today,
 * what that unlocks, and where it leads, so nobody has to pick a goal they don't understand.
 */
export function buildPath(intake: Intake, primary: BucketId, secondary: BucketId): RouteStep[] {
  const region = regionOf(intake);
  const steps: RouteStep[] = [];
  const now = routeName(primary, region);
  const equityLater = !canTakeEquity(intake.status) && (secondary === "seis_angels" || secondary === "micro_vc");
  steps.push({
    when: "now",
    title: now,
    detail:
      primary === "grants"
        ? canTakeEquity(intake.status)
          ? `Start with grants and competitions. You keep all of your company, and a win makes ${isEveryday(intake) ? "lenders and investors" : "investors"} take you more seriously.`
          : "You can apply for many grants and competitions straight away, without a company and without giving away any shares."
        : primary === "accelerators"
          ? "Apply to accelerators that take businesses at your stage. They run on fixed dates, so apply to several. Check each one's terms for how much of your company it takes."
          : primary === "loans"
          ? "Look at start-up and small business loans. Work out the monthly repayment first, and only borrow what your sales can cover."
          : primary === "revenue_first"
          ? `${intake.stage === "revenue" ? "Keep growing on customer money." : "Get your first paying customers, or ask people to pay in advance."} Every pound from a customer is a pound you don't give shares away for.`
          : primary === "micro_vc"
            ? "You have enough to show a small fund. Start conversations now."
            : "You can take angel money today. Start with the people most likely to get what you're building.",
  });
  if (equityLater) {
    steps.push({
      when: "next",
      title: region === "uk" ? "Register a Ltd company, then get SEIS approval" : region === "us" ? "Set up a company investors can buy into" : "Register a company that can issue shares",
      detail:
        region === "uk"
          ? "Investors can't buy shares in a sole trader. A UK Ltd costs £100 online. Then ask HMRC for SEIS advance assurance, so your angels get up to half their money back in tax relief."
          : region === "us"
            ? "Most US angels invest through a SAFE in a Delaware C-corp. Set that up before you pitch."
            : region === "nigeria"
              ? "Register a private limited company with the Corporate Affairs Commission (CAC) so investors can hold shares."
              : "Investors buy shares, so they need a registered company to invest in.",
    });
    steps.push({ when: "later", title: routeName(secondary, region), detail: `With a company in place${primary === "grants" ? " (and grant wins behind you)" : ""}, you go to investors from a much stronger position.` });
  } else if (primary === "accelerators" || primary === "loans") {
    const company = canTakeEquity(intake.status);
    steps.push({
      when: "next",
      title: routeName(secondary, region),
      detail: secondary === "grants" ? "Apply for one or two smaller grants while you wait to hear back. You keep all of your company, and the money helps whatever the answer is." : BUCKETS[secondary].summary,
    });
    if (primary === "accelerators" && !company)
      steps.push({
        when: "later",
        title: region === "uk" ? "Register a Ltd company" : "Register a company",
        detail: "You can apply to many accelerators before you have a company. Most need you to register one before they pay you or take shares.",
      });
  } else {
    if (primary !== "seis_angels" && region === "uk" && intake.status === "uk_ltd" && secondary === "seis_angels") {
      steps.push({ when: "next", title: "Get SEIS approval from HMRC", detail: "Apply for SEIS advance assurance now. It takes a few weeks, and many UK angels won't invest without it." });
    } else if (primary === "seis_angels" && region === "uk" && intake.status === "uk_ltd") {
      steps[0] = { ...steps[0], when: "next" };
      steps.splice(0, 0, { when: "now", title: "Get SEIS approval from HMRC", detail: "Apply for SEIS advance assurance first. It's free, takes a few weeks, and makes a yes from angels much easier." });
    }
    steps.push({
      when: steps.some((s) => s.when === "next") ? "later" : "next",
      title: routeName(secondary, region),
      detail: secondary === "revenue_first" && intake.stage !== "revenue" ? "Get your first paying customers, even a few. Sales are the best proof you can show a funder, and the money is yours to keep." : BUCKETS[secondary].summary,
    });
  }
  const avoids = cleanPrefs(intake.prefs).avoids;
  if (isEveryday(intake) && !avoids.includes("angel") && !steps.some((s) => s.when === "later") && ![primary, secondary].some((b) => b === "seis_angels" || b === "micro_vc"))
    steps.push({
      when: "later",
      title: "An investor, if you want one",
      detail: `An investor gives you money and owns part of your business from then on. ${canTakeEquity(intake.status) ? "" : "You need a limited company before you can sell them a share. "}You'll get better terms once your sales have grown.`,
    });
  return steps;
}

/** The things most first-time founders don't know, for where they are. */
export function buildInsights(intake: Intake): Insight[] {
  const region = regionOf(intake);
  const out: Insight[] = [];
  const prefs = cleanPrefs(intake.prefs);
  if (prefs.likes.includes("accelerator"))
    out.push({
      title: "Many accelerators are investors too",
      body: `Many take a share of your company in return for their money. Y Combinator, for example, takes 7% for $125,000. Others take nothing.${prefs.avoids.some((a) => a === "angel" || a === "fund") ? " You'd rather avoid investors, so look for the ones that take no shares." : " Check the terms before you apply."}`,
    });
  if (isEveryday(intake)) {
    if (region === "uk") out.push({ title: "Start Up Loans", body: "The UK government backs personal loans of up to £25,000 for people starting or growing a young business. You pay a fixed rate of interest and get a free mentor." });
    else if (region === "us") out.push({ title: "SBA microloans", body: "The US Small Business Administration backs loans of up to $50,000 for small businesses, through local non-profit lenders." });
    else if (region === "nigeria") {
      out.push({ title: "Bank of Industry loans", body: "The Bank of Industry is owned by the government and lends to small businesses. It has had programmes for fashion and beauty. Check boi.ng to see what is open now." });
      if (!canTakeEquity(intake.status)) out.push({ title: "You don't need a limited company yet", body: "Many small grants and lenders accept a business name registered with CAC. You only need a limited company when you want to sell a share to an investor." });
    }
    out.push({ title: "Your sales records help you get money", body: "Lenders and grant bodies ask for proof of sales. Write down every sale, and put the money through a bank account in the business's name." });
    out.push({ title: "Never pay to get a grant", body: "Real grants don't ask you to pay a fee before they send the money. If someone does, or messages you first to say you've won, it's a scam." });
    if (out.length < 4) out.push({ title: "A loan ends, but a share doesn't", body: "Once you've repaid a loan, you owe nothing more. An investor owns part of your business, and part of its profits, for as long as they keep their share." });
    return out.slice(0, 4);
  }
  if (region === "uk") {
    out.push({
      title: "SEIS: investors get up to half their money back",
      body: "Under SEIS, a UK angel who invests in your company can claim back up to 50% of it as income tax relief. You can raise up to £250,000 this way. It's free to apply, and it makes angel investors in the UK much more likely to say yes.",
    });
    if (!canTakeEquity(intake.status))
      out.push({ title: "Sole traders can't sell shares", body: "Investors buy a slice of a company. As a sole trader there's nothing for them to buy, which is why setting up a Ltd comes before angels." });
    out.push({ title: "R&D tax relief", body: "If you're solving a technical problem, part of what you spend on development can come back from HMRC, even before you make a profit." });
  } else if (region === "us") {
    out.push({ title: "SAFEs are the normal first deal", body: "Most US angels invest with a SAFE: they give you money now and get shares later, at your next priced round. It's quick and cheap to agree." });
    out.push({ title: "SBIR grants", body: "US federal agencies give non-dilutive SBIR grants to small companies doing research and development. You keep all of your company." });
  } else if (region === "nigeria") {
    out.push({ title: "Register with CAC first", body: "Investors and most programmes need a company registered with the Corporate Affairs Commission. You can do it online." });
    out.push({ title: "Money can come from anywhere", body: "Your customers are in Nigeria, but funders in the UK, the US and elsewhere back companies with impact here. FundPatnr searches all of them." });
  } else {
    out.push({ title: "Money can come from anywhere", body: "Funders in many countries back companies whose customers are elsewhere. FundPatnr searches beyond your own country." });
  }
  out.push({ title: "Grants make investors more confident", body: "A grant win means someone independent has already checked your plan. It's one of the cheapest ways to look less risky." });
  return out.slice(0, 4);
}

/** How the plan answers what the founder asked for, including when it can't start there yet. */
function whyPrefs(primary: BucketId, secondary: BucketId, intake: Intake): string[] {
  const prefs = cleanPrefs(intake.prefs);
  const out: string[] = [];
  const liked = likedBuckets(prefs, intake.status);
  if (liked.now.includes(primary)) out.push(`You told me you'd like ${listTypes(prefs.likes)}, so your plan is built around that.`);
  if (liked.later.length) out.push(`You'd like ${listTypes(prefs.likes.filter((l) => liked.later.includes(BUCKET_FOR[l])))}. They buy shares, so you need to register a company first. This plan gets you ready for them.`);
  if (prefs.avoids.length) out.push(`You'd rather avoid ${listTypes(prefs.avoids)}, so ${prefs.avoids.length > 1 ? "those come" : "that comes"} last in your funding matches.`);
  if (secondary === "grants" && prefs.avoids.includes("grant")) out.push("I kept a small grant as your backup. It takes nothing from your company, and a little money still helps while you wait for the rest.");
  return out;
}

function buildWhy(primary: BucketId, secondary: BucketId, intake: Intake, sectors: string[]): string[] {
  const stage = stageWords(intake);
  const why: string[] = whyPrefs(primary, secondary, intake);
  switch (primary) {
    case "seis_angels":
      why.push(`You're ${stage}. Angel investors often invest at this point, before a business has sales to show.`);
      why.push(`Your ask of ${askText(intake)} fits a single angel cheque or a small group of 2–4 angels, so you don't need a fund to say yes.`);
      if (intake.status === "uk_ltd") why.push("As a UK Ltd you can offer SEIS tax relief. Angels get up to 50% of their money back as income tax relief, which makes 'yes' much easier.");
      if (intake.status === "pre_inc") why.push("You'll need to register a UK Ltd before anyone can invest, so treat that as step one.");
      break;
    case "grants":
      if (isEveryday(intake)) {
        why.push("You don't pay a grant back, and you keep all of your business.");
        why.push(intake.stage === "revenue" ? "You already have customers who pay you. That is strong proof, and many people who apply for grants don't have it." : "Some grants and competitions are for people who are just starting, so you don't need a long history of sales.");
        why.push("A business like yours usually grows from its sales. Most investment funds only back companies they think can become very large, so a no from them says nothing about how good your business is.");
        break;
      }
      why.push(`Because you're ${stage}, investors would want a large share of your company for a small amount of money. With a grant you keep all your shares.`);
      if (sectors.some((s) => GRANT_SECTORS.includes(s)))
        why.push(`What you're building touches ${sectors.filter((s) => GRANT_SECTORS.includes(s)).join(" and ").replace(/_/g, " ")}, which innovation bodies actively fund.`);
      if (intake.status === "sole_trader") why.push("Investors can only buy shares in a limited company, and your business isn't one yet. Grants are open to you now.");
      why.push("Grant money also makes later investors more confident: someone independent has already checked your plan.");
      break;
    case "micro_vc":
      why.push(`You're ${stage}, which gives a small fund something concrete to judge: real usage, not just a slide.`);
      why.push("Micro-VCs can lead a round and bring follow-on money, which matters once you need more than one or two angels.");
      break;
    case "accelerators":
      why.push(`You're ${stage}. Many accelerators take businesses this early, and they judge the founder as much as the numbers.`);
      why.push("You get mentors and other founders to learn from as well as money, which helps most when it's your first business.");
      break;
    case "loans":
      why.push("With a loan you keep all of your company, and you know exactly what it will cost you.");
      if (intake.stage === "revenue") why.push("You already have sales, so a lender can see how you would pay the money back.");
      break;
    case "revenue_first":
      if (intake.stage !== "revenue") {
        why.push("Money from customers doesn't cost you any shares, and a first sale is the best proof funders can see.");
        break;
      }
      why.push("You're already making money. Money from customers is funding you don't have to give away shares for.");
      why.push("Revenue-based finance and pre-sales let you grow now. Raising equity later, with better numbers, means giving away far less.");
      break;
  }
  if (intake.spend.trim()) {
    why.push(`Your first spend ("${intake.spend.trim().slice(0, 90)}${intake.spend.length > 90 ? "…" : ""}") tells funders ${/\d/.test(intake.spend) ? "clearly what their money pays for. Keep it that specific" : "what their money pays for. Add a number, such as how many or for how long, to make it stronger"}.`);
  }
  return why;
}

export function buildChecklist(intake: Intake, primary: BucketId): ChecklistItem[] {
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

/** How each type of funding reads in "Go for ... first, then ...". */
const GO_FOR: Record<BucketId, string> = {
  seis_angels: "angel investors",
  grants: "grants",
  micro_vc: "small early-stage funds",
  revenue_first: "more sales to customers",
  accelerators: "accelerators",
  loans: "a loan",
};

export function buildBriefing(intake: Intake): Briefing {
  const sectors = detectSectors(intake.building);
  const [primary, secondary] = pickBuckets(intake, sectors);
  const notYet =
    primary === "revenue_first"
      ? "Don't contact large venture capital funds yet. Selling shares later, when your sales are higher, means giving away less of your company."
      : primary === "grants"
        ? isEveryday(intake)
          ? "Investment funds. They look for companies that can grow very large very quickly, and they rarely back shops, farms, kitchens or salons."
          : "Don't contact large venture capital funds yet. Most will tell you to come back when your business is bigger."
        : primary === "accelerators"
          ? "Don't pay to join an accelerator without checking who they've helped. Leave large venture capital funds until you have more to show them."
          : primary === "loans"
          ? "Don't borrow more than your sales can pay back. Leave large venture capital funds for later too."
          : primary === "micro_vc"
          ? "Skip Series A funds for now. They want much bigger numbers than you need to show today."
          : "Skip big VC funds for now. Their minimum cheques are bigger than what you need, and they want more traction.";

  const avoids = cleanPrefs(intake.prefs).avoids;
  const nextSteps = [
    isEveryday(intake)
      ? intake.status === "pre_inc"
        ? "Register your business, even just as a business name or sole trader. Many grants and lenders ask for it."
        : "Get your last six months of sales written down in one place. Funders will ask for it."
      : !canTakeEquity(intake.status)
      ? avoids.includes("angel") && avoids.includes("fund")
        ? "Register a company when a funder asks you to have one. You can start applying before that."
        : regionOf(intake) === "uk"
        ? "When you're ready for investors, register a UK Ltd at Companies House (about a day, £100 online)."
        : "When you're ready for investors, register a company that can issue shares."
      : null,
    intake.status === "uk_ltd" && primary !== "revenue_first" && !isEveryday(intake) ? "Apply for SEIS Advance Assurance with HMRC (allow 4–8 weeks)." : null,
    "Work through the \"What funders check\" list below, starting with the first open step.",
    `Choose 2 to 5 ${primary === "accelerators" ? "accelerators" : primary === "grants" && secondary === "seis_angels" ? "grants and angel investors" : isEveryday(intake) && primary === "grants" ? "grants" : "funders"} in Funding matches.`,
    primary === "accelerators" || isEveryday(intake) ? "Open Apply to write your answers on their forms, and fill in your pitch pack." : "Fill in your pitch pack, then send from Outreach.",
  ].filter(Boolean) as string[];

  return {
    primary,
    secondary,
    headline: `Go for ${GO_FOR[primary]} first, then ${GO_FOR[secondary]}.`,
    why: buildWhy(primary, secondary, intake, sectors),
    notYet,
    nextSteps,
    checklist: buildChecklist(intake, primary),
    sectorTags: sectors,
    source: "rules",
    path: buildPath(intake, primary, secondary),
    insights: buildInsights(intake),
  };
}
