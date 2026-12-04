/** One search result, the same shape whichever provider found it. */
export type SearchHit = {
  url: string;
  title: string;
  publishedDate?: string;
  /** Short passages from the page that match the search. */
  highlights: string[];
  provider: string;
};

/**
 * A single search that is one step of a bigger job (finding funding for one
 * founder, or filling one category). `objective` says what the step is for:
 * which pages should rank first, which to skip, and which facts to pull.
 */
export type SearchRequest = { query: string; objective: string };

export interface SearchProvider {
  name: string;
  /** True when the provider's key is set. */
  ready(): boolean;
  search(req: SearchRequest): Promise<SearchHit[]>;
}
