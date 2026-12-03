import type { Target } from "./types";

/**
 * DEMO DATASET — ILLUSTRATIVE ONLY.
 *
 * Angel and fund profiles below are fictional composites modelled on common
 * UK early-stage investor patterns. Names are invented and every email uses
 * the reserved example.com domain, so nothing here is a real contact.
 *
 * Grant/scheme entries describe the *type* of programme that exists in the UK
 * (e.g. Innovate UK competitions run through the Innovation Funding Service,
 * SEIS Advance Assurance via HMRC). Rounds open and close; amounts and
 * eligibility are typical ranges, not a live listing. Always verify on the
 * official site before applying.
 *
 * Replace this with live results by setting SCOUT_WEBHOOK_URL.
 */
export const SEED_TARGETS: Target[] = [
  // ── Angels ───────────────────────────────────────────────
  {
    id: "ang-01", kind: "angel", name: "Priya Raman", org: "Operator angel · ex-fintech COO",
    chequeMin: 15000, chequeMax: 50000, stages: ["prototype", "live"], sectors: ["fintech", "b2b_saas", "ai"],
    requiresUkLtd: true, seis: true, channel: "Direct Cold Email", contact: "priya.raman@example.com",
    thesis: "Backs first-time founders automating boring back-office work for small businesses.",
    timing: "Writing 4–6 cheques this year; prefers to see a working prototype.", illustrative: true,
  },
  {
    id: "ang-02", kind: "angel", name: "Tom Adeyemi", org: "First-time angel · sold a logistics startup",
    chequeMin: 10000, chequeMax: 25000, stages: ["idea", "prototype"], sectors: ["marketplace", "consumer", "generalist"],
    requiresUkLtd: true, seis: true, channel: "Warm Intro / LinkedIn", contact: "linkedin.com/in/example-tom-adeyemi",
    thesis: "Just started angel investing. Looks for scrappy founders who talk to customers every week.",
    timing: "Testing the waters with small SEIS cheques; replies fast to short, specific messages.", illustrative: true,
  },
  {
    id: "ang-03", kind: "angel", name: "Dr. Helen Marsh", org: "Clinician angel · NHS consultant",
    chequeMin: 20000, chequeMax: 75000, stages: ["prototype", "live"], sectors: ["health", "ai", "impact"],
    requiresUkLtd: true, seis: true, channel: "Direct Cold Email", contact: "h.marsh@example.com",
    thesis: "Invests where she understands the clinical workflow and can open doors to trusts.",
    timing: "Active now; asks for a one-page memo before any call.", illustrative: true,
  },
  {
    id: "ang-04", kind: "angel", name: "Marcus Lindqvist", org: "Climate angel · energy engineer",
    chequeMin: 25000, chequeMax: 100000, stages: ["prototype", "live", "revenue"], sectors: ["climate", "deeptech", "impact"],
    requiresUkLtd: true, seis: true, channel: "Direct Cold Email", contact: "marcus@example.com",
    thesis: "Backs measurable carbon reduction with a credible path to revenue.",
    timing: "Co-invests alongside grants; likes founders who already applied for Innovate UK.", illustrative: true,
  },
  {
    id: "ang-05", kind: "angel", name: "Aisha Khan", org: "Angel syndicate lead · 40 members",
    chequeMin: 50000, chequeMax: 150000, stages: ["live", "revenue"], sectors: ["consumer", "edtech", "generalist"],
    requiresUkLtd: true, seis: true, channel: "Application Portal", contact: "https://example.com/syndicate-apply",
    thesis: "Pools members' cheques into one SEIS/EIS round for consumer and education products.",
    timing: "Monthly pitch evening; applications close a week before.", illustrative: true,
  },
  {
    id: "ang-06", kind: "angel", name: "James O'Connell", org: "SaaS angel · ex-CTO",
    chequeMin: 10000, chequeMax: 40000, stages: ["idea", "prototype", "live"], sectors: ["b2b_saas", "ai", "generalist"],
    requiresUkLtd: false, seis: false, channel: "Direct Cold Email", contact: "james.oc@example.com",
    thesis: "Technical angel who backs solo technical founders and helps with first hires.",
    timing: "Invests year-round; global founders welcome via SAFE.", illustrative: true,
  },
  {
    id: "ang-07", kind: "angel", name: "Sofia Mendes", org: "Impact angel · social enterprise founder",
    chequeMin: 10000, chequeMax: 30000, stages: ["idea", "prototype", "live"], sectors: ["impact", "edtech", "health", "consumer"],
    requiresUkLtd: true, seis: true, channel: "Warm Intro / LinkedIn", contact: "linkedin.com/in/example-sofia-mendes",
    thesis: "Backs underrepresented founders solving problems they've lived.",
    timing: "Open to first conversations at idea stage; prefers a personal story up front.", illustrative: true,
  },
  // ── Micro-VCs ────────────────────────────────────────────
  {
    id: "vc-01", kind: "micro_vc", name: "Northlight Pre-Seed", org: "Micro-VC · £20m fund",
    chequeMin: 100000, chequeMax: 250000, stages: ["prototype", "live"], sectors: ["b2b_saas", "ai", "fintech"],
    requiresUkLtd: false, seis: true, channel: "Application Portal", contact: "https://example.com/northlight-apply",
    thesis: "Leads pre-seed rounds for software that sells to businesses.",
    timing: "Deploying now; decisions in about 3 weeks.", illustrative: true,
  },
  {
    id: "vc-02", kind: "micro_vc", name: "Kestrel Ventures", org: "Micro-VC · regional fund",
    chequeMin: 50000, chequeMax: 150000, stages: ["idea", "prototype", "live"], sectors: ["generalist"],
    requiresUkLtd: true, seis: true, channel: "Direct Cold Email", contact: "hello@example.com",
    thesis: "Backs founders based outside London across any sector.",
    timing: "Quarterly investment committee; next intake in about 6 weeks.", illustrative: true,
  },
  {
    id: "vc-03", kind: "micro_vc", name: "Greenshoot Capital", org: "Climate pre-seed fund",
    chequeMin: 75000, chequeMax: 300000, stages: ["prototype", "live", "revenue"], sectors: ["climate", "deeptech"],
    requiresUkLtd: false, seis: true, channel: "Application Portal", contact: "https://example.com/greenshoot",
    thesis: "Pre-seed for climate hardware and software with a measurable CO₂ story.",
    timing: "Rolling applications; partners reply within 10 days.", illustrative: true,
  },
  {
    id: "vc-04", kind: "micro_vc", name: "Halo Health Fund", org: "Healthtech micro-VC",
    chequeMin: 100000, chequeMax: 400000, stages: ["live", "revenue"], sectors: ["health"],
    requiresUkLtd: false, seis: false, channel: "Direct Cold Email", contact: "deals@example.com",
    thesis: "Backs digital health with a route to NHS or insurer buyers.",
    timing: "Looking for live pilots; slower process (6–8 weeks).", illustrative: true,
  },
  {
    id: "vc-05", kind: "micro_vc", name: "Commonwealth Revenue Partners", org: "Revenue-based finance",
    chequeMin: 25000, chequeMax: 500000, stages: ["revenue"], sectors: ["generalist"],
    requiresUkLtd: false, seis: false, channel: "Application Portal", contact: "https://example.com/rbf",
    thesis: "Advances cash against recurring revenue, repaid as a share of monthly sales. No equity.",
    timing: "Decisions in days once bank and billing data are connected.", illustrative: true,
  },
  // ── Grants & schemes ─────────────────────────────────────
  {
    id: "gr-01", kind: "grant", name: "Innovate UK open competition", org: "Innovate UK (UKRI)",
    chequeMin: 25000, chequeMax: 500000, stages: ["prototype", "live", "revenue"], sectors: ["generalist"],
    requiresUkLtd: true, seis: false, channel: "Application Portal", contact: "https://apply-for-innovation-funding.service.gov.uk",
    thesis: "Funds game-changing, commercially viable innovation projects from UK businesses. Highly competitive.",
    timing: "Rounds open and close through the year. Check the portal for what's open now.", illustrative: true,
  },
  {
    id: "gr-02", kind: "grant", name: "Sector innovation competition", org: "Innovate UK themed calls",
    chequeMin: 50000, chequeMax: 250000, stages: ["prototype", "live"], sectors: ["climate", "health", "ai", "deeptech"],
    requiresUkLtd: true, seis: false, channel: "Application Portal", contact: "https://apply-for-innovation-funding.service.gov.uk",
    thesis: "Themed calls (e.g. net zero, healthy ageing, AI adoption) that fund feasibility and early development.",
    timing: "Themes change each cycle. Typical 6–8 week application window.", illustrative: true,
  },
  {
    id: "gr-03", kind: "grant", name: "Regional innovation voucher / growth grant", org: "Local growth hub or combined authority",
    chequeMin: 5000, chequeMax: 25000, stages: ["idea", "prototype", "live"], sectors: ["generalist"],
    requiresUkLtd: false, seis: false, channel: "Application Portal", contact: "https://www.gov.uk/business-finance-support",
    thesis: "Small, fast grants to pay for expert help, prototyping or first hires in your region.",
    timing: "Often first-come, first-served. Availability varies by area.", illustrative: true,
  },
  {
    id: "gr-04", kind: "grant", name: "University proof-of-concept fund", org: "University enterprise office",
    chequeMin: 10000, chequeMax: 50000, stages: ["idea", "prototype"], sectors: ["deeptech", "health", "climate", "ai"],
    requiresUkLtd: false, seis: false, channel: "Application Portal", contact: "https://example.com/university-poc",
    thesis: "Funds early technical validation, usually alongside a university partner.",
    timing: "Typically two calls a year.", illustrative: true,
  },
  {
    id: "gr-05", kind: "grant", name: "SBRI challenge contract", org: "Public-sector challenge (SBRI)",
    chequeMin: 50000, chequeMax: 1000000, stages: ["prototype", "live"], sectors: ["health", "climate", "impact", "ai"],
    requiresUkLtd: false, seis: false, channel: "Application Portal", contact: "https://www.gov.uk/government/collections/sbri-the-small-business-research-initiative",
    thesis: "Public bodies pay companies to solve a specific problem. 100% funded, and you keep your IP.",
    timing: "Challenge-specific deadlines. Watch for ones matching your problem.", illustrative: true,
  },
  {
    id: "gr-06", kind: "grant", name: "SEIS Advance Assurance", org: "HMRC (pathway, not cash)",
    chequeMin: 0, chequeMax: 250000, stages: ["idea", "prototype", "live"], sectors: ["generalist"],
    requiresUkLtd: true, seis: true, channel: "Application Portal", contact: "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance",
    thesis: "Not money itself. It pre-approves your round so UK angels can claim up to 50% income tax relief.",
    timing: "Apply before you pitch angels; HMRC takes several weeks.", illustrative: true,
  },
];
