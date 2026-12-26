/** Free-plan limits, shared by the browser and the server. */
export const FREE_MATCH_LIMIT = 3;
export const FREE_EXPORT_LIMIT = 3;

/**
 * Businesses one account can hold. Every other limit (AI writing, searches, applications, alerts)
 * is counted across the whole account, so a second business shares the allowance, never doubles it.
 */
export const BUSINESS_LIMITS = { free: 1, pro: 3 } as const;

/**
 * The most Claude may cost for one Pro account in 30 days, in pounds. Claude stops starting new
 * work for them once it is reached (lib/ai-gate.ts). Free accounts are recorded but have no limit in pounds.
 */
export const PRO_CLAUDE_GBP = 6;

/** Funders Claude checks in depth for one account in 30 days: the biggest cost per founder, at about a quarter of a penny each. */
export const FUNDERS_JUDGED = { free: 60, pro: 300 } as const;

/** Names the business a browser tab is working on. The server checks it belongs to the signed-in founder. */
export const BUSINESS_HEADER = "x-fundpatnr-business";
