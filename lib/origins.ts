import type { Queryable } from "./funding/db";

/** How a founder can say they heard about us. Fixed choices, so nobody types anything personal. */
export const HEARD = {
  friend: "A friend or colleague",
  social: "Social media",
  search: "Google or another search",
  ai: "ChatGPT, Claude or another AI",
  event: "An event or community",
  news: "An article, podcast or newsletter",
  other: "Somewhere else",
} as const;
export type Heard = keyof typeof HEARD;

/** Notes the country a founder is in when they open FundPatnr. Never holds up or breaks the page. */
export async function noteCountry(q: Queryable, userId: number, country: string | null) {
  if (!country || !/^[A-Z]{2}$/.test(country)) return;
  await q
    .query(
      `insert into founder_countries_seen (user_id, country) values ($1, $2)
       on conflict (user_id, country) do update set last_seen = current_date where founder_countries_seen.last_seen < current_date`,
      [userId, country],
    )
    .catch((e) => console.error("country not saved", e));
}
