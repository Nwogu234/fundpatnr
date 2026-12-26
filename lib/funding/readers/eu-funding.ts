/**
 * EU calls for proposals from the Funding & Tenders portal's public search
 * service (the one the portal itself uses, no key needed beyond the public
 * "SEDIA" key). It is not formally documented, so parsing is defensive and
 * the reader logs what it saw.
 * Type codes 1 and 2 are grant calls (topics). The status filter in the
 * query narrows results, but each record's status is worked out from its
 * dates and closed calls are dropped.
 */
import { USER_AGENT, isoDate, num, type ProgrammeRecord, type Reader } from "./types";

const ENDPOINT = "https://api.tech.ec.europa.eu/search-api/prod/rest/search";
const SEARCHES = ["SME", "startup", "innovation", "EIC Accelerator", "scale-up", "digital"];

type Meta = Record<string, unknown>;
type Hit = { reference?: string; url?: string; summary?: string; content?: string; metadata?: Meta };
type Resp = { totalResults?: number; results?: Hit[] };

const first = (m: Meta | undefined, k: string): string | undefined => {
  const v = m?.[k];
  const x = Array.isArray(v) ? v[0] : v;
  return x == null ? undefined : String(x);
};

/** The portal's own status codes proved unreliable in testing, so status comes from the dates. */
function statusFromDates(opens?: string, deadline?: string): ProgrammeRecord["status"] {
  const today = new Date().toISOString().slice(0, 10);
  if (deadline && deadline < today) return "closed";
  if (opens && opens > today) return "upcoming";
  return deadline || opens ? "open" : "unknown";
}

/** Horizon calls (apart from the EIC, which backs single companies) normally need a consortium. Said first, so it isn't missed. */
const consortiumNote = (id: string) => (/^horizon-(?!eic)/i.test(id) ? "Joint research call: normally needs at least three organisations from different European countries applying together. " : "");

function toRecord(h: Hit): ProgrammeRecord | null {
  const m = h.metadata ?? {};
  const id = first(m, "identifier") ?? first(m, "callIdentifier") ?? h.reference;
  const title = first(m, "title") ?? h.summary ?? h.content;
  if (!id || !title) return null;
  let budget: number | undefined;
  try {
    const overview = JSON.parse(first(m, "budgetOverview") ?? "null");
    const actions = overview?.budgetTopicActionMap ? Object.values(overview.budgetTopicActionMap).flat() as { budgetYearMap?: Record<string, number>; maxContribution?: number }[] : [];
    budget = actions.map((a) => num(a.maxContribution)).find((x) => x !== undefined);
  } catch { /* budget stays unknown */ }
  return {
    kind: "programme",
    sourceKey: `eu-ft-${id}`,
    title: title.slice(0, 300),
    category: "grant",
    funderName: "European Commission",
    url: `https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/${id.toLowerCase()}`,
    summary: (consortiumNote(id) + (first(m, "descriptionByte") ?? h.content ?? "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000) || undefined,
    investsIn: ["EU"],
    currency: "EUR",
    amountMax: budget,
    equityTaken: false,
    opensAt: isoDate(first(m, "startDate")),
    deadline: isoDate(first(m, "deadlineDate")),
    // A withdrawn call stays on the portal, renamed "... - CANCELLED". Saved as unknown, which hides it.
    status: /\bcancelled\b/i.test(title) ? "unknown" : statusFromDates(isoDate(first(m, "startDate")), isoDate(first(m, "deadlineDate"))),
  };
}

export const euFunding: Reader = {
  name: "eu_funding",
  dailyRequests: 30,
  async *read({ limit, log }) {
    const seen = new Set<string>();
    let requests = 0;
    const query = { bool: { must: [{ terms: { type: ["1", "2"] } }, { terms: { status: ["31094501", "31094502"] } }] } };
    for (const text of SEARCHES) {
      for (let page = 1; page <= 3; page++) {
        if (seen.size >= limit || requests >= this.dailyRequests) return;
        requests++;
        const form = new FormData();
        form.append("query", new Blob([JSON.stringify(query)], { type: "application/json" }));
        form.append("languages", new Blob([JSON.stringify(["en"])], { type: "application/json" }));
        const url = `${ENDPOINT}?apiKey=SEDIA&text=${encodeURIComponent(text)}&pageSize=50&pageNumber=${page}`;
        const res = await fetch(url, { method: "POST", body: form, headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw new Error(`${res.status} from EU search`);
        const data = (await res.json()) as Resp;
        const hits = data.results ?? [];
        log(`"${text}" page ${page}: ${hits.length} of ${data.totalResults ?? "?"}`);
        for (const h of hits) {
          const rec = toRecord(h);
          if (!rec || rec.status === "closed" || seen.has(rec.sourceKey)) continue;
          seen.add(rec.sourceKey);
          yield rec;
        }
        if (hits.length < 50) break;
      }
    }
  },
};
