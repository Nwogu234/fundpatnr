/** Only public web pages: no local or private network addresses. Returns the cleaned address, or null. */
export function publicUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return null;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[")) return null; // bare IPs
    return u.href;
  } catch {
    return null;
  }
}
