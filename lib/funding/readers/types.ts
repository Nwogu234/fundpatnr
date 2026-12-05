import type { FundingCategory } from "../categories";

/** A funding call or programme as a reader found it, before it is saved. */
export type ProgrammeRecord = {
  kind: "programme";
  /** Stable id from the source, used to build the slug, e.g. "simpler-grants:12345". */
  sourceKey: string;
  title: string;
  category: FundingCategory;
  funderName?: string;
  funderCountry?: string;
  url: string;
  summary?: string;
  eligibility?: string;
  investsIn?: string[];
  founderCountries?: string[];
  impactMarkets?: string[];
  sectors?: string[];
  currency?: string;
  amountMin?: number;
  amountMax?: number;
  equityTaken?: boolean;
  opensAt?: string;   // YYYY-MM-DD
  deadline?: string;  // YYYY-MM-DD
  rolling?: boolean;
  /** Countries the founder must move to, to take part (e.g. an accelerator abroad). */
  relocateTo?: string[];
  /** True if the programme gets founders a visa or residence permit. */
  visaSupport?: boolean;
  /** How often it runs again, e.g. "twice a year", if the page says. */
  recurs?: string;
  status: "upcoming" | "open" | "closed" | "unknown";
};

/** A funder as a reader found it, optionally with a deal that proves it is active. */
export type FunderRecord = {
  kind: "funder";
  sourceKey: string;
  name: string;
  category: FundingCategory;
  website?: string;
  summary?: string;
  hqCountry?: string;
  investsIn?: string[];
  sectors?: string[];
  registryIds?: Record<string, string>;
  deal?: { companyName: string; companyCountry?: string; round?: string; currency?: string; amount?: number; announcedOn?: string };
  url: string;
};

export type ReaderRecord = ProgrammeRecord | FunderRecord;

export interface Reader {
  /** Short id, also used as the provider name for daily caps. */
  name: string;
  /** Env var the reader needs, if any. */
  needsKey?: string;
  /** Max requests per nightly run, to stay well inside free limits. */
  dailyRequests: number;
  read(opts: { limit: number; log: (msg: string) => void }): AsyncGenerator<ReaderRecord>;
}

export const USER_AGENT = "FundPatnr funding research (services@fundpatnr.com)";

/** fetch with a timeout and our user agent; throws on non-2xx with the status. */
export async function getJSON<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${new URL(url).hostname}`);
  return (await res.json()) as T;
}

export const isoDate = (v: unknown): string | undefined => {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
};

export const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? Number(v.replace(/[^0-9.]/g, "")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
