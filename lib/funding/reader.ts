/**
 * Turns a web page into plain text for Claude to read. Our own fetch first
 * (free and unlimited), then Jina Reader for pages that need a browser, then
 * Firecrawl as a last resort. Respects a simple robots.txt Disallow check.
 */
import type { Queryable } from "./db";
import { takeProviderCall } from "./db";
import { USER_AGENT } from "./readers/types";

const MAX_CHARS = 60_000;

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|nav|footer)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

const robotsCache = new Map<string, string[]>();
export async function allowedByRobots(url: URL): Promise<boolean> {
  if (!robotsCache.has(url.host)) {
    let rules: string[] = [];
    try {
      const res = await fetch(`${url.protocol}//${url.host}/robots.txt`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        let applies = false;
        for (const line of (await res.text()).split("\n")) {
          const [k, ...rest] = line.split(":");
          const v = rest.join(":").trim();
          if (/^user-agent$/i.test(k.trim())) applies = v === "*" || /fundpatnr/i.test(v);
          else if (applies && /^disallow$/i.test(k.trim()) && v) rules.push(v);
        }
      }
    } catch { rules = []; }
    robotsCache.set(url.host, rules);
  }
  return !robotsCache.get(url.host)!.some((p) => url.pathname.startsWith(p));
}

export async function readPage(q: Queryable, rawUrl: string): Promise<{ text: string; via: string } | null> {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!(await allowedByRobots(url))) return null;

  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain" }, signal: AbortSignal.timeout(15000) });
    if (res.ok && /text\/(html|plain)/.test(res.headers.get("content-type") ?? "")) {
      const text = htmlToText(await res.text());
      if (text.length > 800) return { text: text.slice(0, MAX_CHARS), via: "direct" };
    }
  } catch { /* fall through to Jina */ }

  if (await takeProviderCall(q, "jina", 300)) {
    try {
      const res = await fetch(`https://r.jina.ai/${url.href}`, {
        headers: { Accept: "text/plain", ...(process.env.JINA_API_KEY ? { Authorization: `Bearer ${process.env.JINA_API_KEY}` } : {}) },
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        const text = (await res.text()).trim();
        if (text.length > 800) return { text: text.slice(0, MAX_CHARS), via: "jina" };
      }
    } catch { /* fall through to Firecrawl */ }
  }

  if (process.env.FIRECRAWL_API_KEY && (await takeProviderCall(q, "firecrawl", 30))) {
    try {
      const res = await fetch("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.href, formats: ["markdown"] }),
        signal: AbortSignal.timeout(45000),
      });
      const body = (await res.json()) as { data?: { markdown?: string } };
      if (res.ok && body.data?.markdown) return { text: body.data.markdown.slice(0, MAX_CHARS), via: "firecrawl" };
    } catch { /* give up */ }
  }
  return null;
}
