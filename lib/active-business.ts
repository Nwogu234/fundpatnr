import { BUSINESS_HEADER } from "./limits";

/**
 * Which business this browser tab is working on. Kept per tab, so two tabs can have two
 * businesses open without one saving over the other; the last one used is remembered for new tabs.
 */
const KEY = "fundpatnr.business.v1";

let active: string | null = null;

function read(): string | null {
  try {
    return sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const activeBusiness = () => active;

/** Sets the business this page is about, for its API calls and for later page loads. */
export function setActiveBusiness(id: string | null) {
  active = id;
  openNext(id);
}

/** Chooses what the next page load opens. This page keeps talking about its own business until it's gone. */
export function openNext(id: string | null) {
  try {
    for (const s of [sessionStorage, localStorage]) {
      if (id) s.setItem(KEY, id);
      else s.removeItem(KEY);
    }
  } catch {
    /* storage unavailable: the tab still knows, a reload opens the first business */
  }
}

/**
 * Adds the tab's business to every call to our own API. Done once here rather than at each
 * fetch, because a call that forgot it would quietly read and write the wrong business.
 */
function tagRequests() {
  const w = window as typeof window & { __fpTagged?: boolean };
  if (w.__fpTagged) return;
  w.__fpTagged = true;
  const plain = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (!active || typeof input !== "string" || !input.startsWith("/api/") || input.startsWith("/api/auth/")) return plain(input, init);
    const headers = new Headers(init?.headers);
    headers.set(BUSINESS_HEADER, active);
    return plain(input, { ...init, headers });
  };
}

if (typeof window !== "undefined") {
  active = read();
  tagRequests();
}
