/**
 * US federal grants from Simpler.Grants.gov (free, needs GRANTS_GOV_API_KEY).
 * Docs: https://wiki.simpler.grants.gov/product/api/search-opportunities
 * We ask for open and forecast opportunities that match founder-relevant
 * searches. Eligibility is kept as text so the matcher can decide later.
 */
import { getJSON, isoDate, num, type ProgrammeRecord, type Reader } from "./types";

const SEARCHES = ["SBIR", "STTR", "small business innovation", "startup", "entrepreneur", "commercialization", "technology transfer"];

type Opportunity = {
  opportunity_id: string;
  opportunity_number?: string;
  opportunity_title: string;
  agency_name?: string;
  post_date?: string;
  close_date?: string;
  opportunity_status?: string;
  funding_category?: string | string[];
  award_floor?: number | string;
  award_ceiling?: number | string;
  applicant_types?: string[];
  summary?: string | { summary_description?: string; award_floor?: number; award_ceiling?: number; close_date?: string; post_date?: string; applicant_types?: string[] };
};

type SearchResponse = { data: Opportunity[]; pagination_info?: { total_pages?: number; total_records?: number } };

/** Applicant types a founder or their company can use. A notice that lists only others (states, universities, nonprofits) isn't for them. */
const FOUNDER_CAN_APPLY = /small_business|for_profit|individual|unrestricted|other/;

/** Agencies leave old forecasts up for years. One posted over a year ago with no closing date isn't coming. */
const STALE_FORECAST_DAYS = 365;

export function toRecord(o: Opportunity): ProgrammeRecord {
  // The docs show summary as text; older responses nest fields inside it. Accept both.
  const s = typeof o.summary === "object" && o.summary ? o.summary : {};
  const text = typeof o.summary === "string" ? o.summary : s.summary_description;
  const applicants = o.applicant_types ?? s.applicant_types ?? [];
  const status = o.opportunity_status === "forecasted" ? "upcoming" : o.opportunity_status === "posted" ? "open" : o.opportunity_status === "closed" ? "closed" : "unknown";
  const posted = isoDate(o.post_date ?? s.post_date);
  const staleForecast = status === "upcoming" && !(o.close_date ?? s.close_date) && !!posted && Date.now() - Date.parse(posted) > STALE_FORECAST_DAYS * 86_400_000;
  const closedToFounders = applicants.length > 0 && !applicants.some((a) => FOUNDER_CAN_APPLY.test(a));
  return {
    kind: "programme",
    sourceKey: `simpler-grants-${o.opportunity_id}`,
    title: o.opportunity_title,
    category: "grant",
    funderName: o.agency_name,
    funderCountry: "US",
    url: `https://simpler.grants.gov/opportunity/${o.opportunity_id}`,
    summary: text?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000),
    eligibility: applicants.length ? `Who can apply: ${applicants.join(", ").replace(/_/g, " ")}` : undefined,
    investsIn: ["US"],
    sectors: [o.funding_category].flat().filter((x): x is string => !!x),
    currency: "USD",
    amountMin: num(o.award_floor ?? s.award_floor),
    amountMax: num(o.award_ceiling ?? s.award_ceiling),
    equityTaken: false,
    opensAt: posted,
    deadline: isoDate(o.close_date ?? s.close_date),
    status: closedToFounders || staleForecast ? "unknown" : status, // kept, but not shown to founders
  };
}

export const simplerGrants: Reader = {
  name: "simpler_grants",
  needsKey: "GRANTS_GOV_API_KEY",
  dailyRequests: 60,
  async *read({ limit, log }) {
    const seen = new Set<string>();
    let requests = 0;
    for (const query of SEARCHES) {
      for (let page = 1; page <= 5; page++) {
        if (seen.size >= limit || requests >= this.dailyRequests) return;
        requests++;
        const res = await getJSON<SearchResponse>("https://api.simpler.grants.gov/v1/opportunities/search", {
          method: "POST",
          headers: { "X-API-Key": process.env.GRANTS_GOV_API_KEY ?? "", "Content-Type": "application/json" },
          body: JSON.stringify({
            query,
            filters: { opportunity_status: { one_of: ["posted", "forecasted"] } },
            pagination: { page_offset: page, page_size: 100, sort_order: [{ order_by: "relevancy", sort_direction: "descending" }] },
          }),
        });
        log(`"${query}" page ${page}: ${res.data.length} of ${res.pagination_info?.total_records ?? "?"}`);
        for (const o of res.data) {
          if (seen.has(o.opportunity_id)) continue;
          seen.add(o.opportunity_id);
          yield toRecord(o);
        }
        if (page >= (res.pagination_info?.total_pages ?? 1)) break;
      }
    }
  },
};
