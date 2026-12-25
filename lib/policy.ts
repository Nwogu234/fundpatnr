/**
 * The privacy policy promises to tell signed-in founders when it changes in a way that matters.
 * When it does: set the new date here and say what changed in one or two sentences. The policy page
 * shows the date, and everyone who joined on or before that day sees the notice once.
 */
export const PRIVACY = {
  version: "2026-12-25",
  changed: "It now covers files you upload, facts you add about yourself, speaking instead of typing, and what the FundPatnr team can see: which steps you've reached and the country you sign in from, never what you wrote.",
};

export const policyDate = (version: string) =>
  new Date(`${version}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
