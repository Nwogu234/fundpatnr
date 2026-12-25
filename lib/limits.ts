/** Free-plan limits, shared by the browser and the server. */
export const FREE_MATCH_LIMIT = 3;
export const FREE_EXPORT_LIMIT = 3;

/**
 * Businesses one account can hold. Every other limit (AI writing, searches, applications, alerts)
 * is counted across the whole account, so a second business shares the allowance, never doubles it.
 */
export const BUSINESS_LIMITS = { free: 1, pro: 3 } as const;

/** Names the business a browser tab is working on. The server checks it belongs to the signed-in founder. */
export const BUSINESS_HEADER = "x-fundpatnr-business";
