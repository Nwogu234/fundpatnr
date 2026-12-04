/** The kinds of money FundPatnr tracks. Mirrors the funding_categories table. */
export const FUNDING_CATEGORIES = [
  { slug: "angel", label: "Angel investor" },
  { slug: "angel_network", label: "Angel network or syndicate" },
  { slug: "vc", label: "Venture capital fund" },
  { slug: "tax_relief_fund", label: "Tax-relief fund" },
  { slug: "corporate", label: "Corporate or family office" },
  { slug: "accelerator", label: "Accelerator or studio" },
  { slug: "grant", label: "Grant" },
  { slug: "prize", label: "Competition, prize or fellowship" },
  { slug: "public_finance", label: "Public or development finance" },
  { slug: "alternative", label: "Loans, crowdfunding and credits" },
] as const;

export type FundingCategory = (typeof FUNDING_CATEGORIES)[number]["slug"];

export const isFundingCategory = (s: string): s is FundingCategory =>
  FUNDING_CATEGORIES.some((c) => c.slug === s);
