import { detectSectors, formatGBP } from "./briefing";
import { isLiked } from "./prefs";

import type { BucketId, Intake, Target } from "./types";

const STAGE_SHORT: Record<string, string> = { idea: "idea", prototype: "prototype", live: "live with users", revenue: "making money" };

const KIND_FOR_BUCKET: Record<BucketId, Target["kind"][]> = {
  seis_angels: ["angel"],
  grants: ["grant"],
  micro_vc: ["micro_vc"],
  revenue_first: ["micro_vc"],
  // Neither has a kind of its own: the founder's preference (below) lifts them.
  accelerators: [],
  loans: [],
};

/**
 * Quick rule-based score (0–97) for a target vs a founder profile. It picks the shortlist
 * that Claude then judges properly (lib/funding/judge.ts); Claude's score replaces it.
 */
export function scoreTarget(t: Target, intake: Intake, primary?: BucketId, secondary?: BucketId, nicheTags: string[] = []): Target {
  const sectors = [...detectSectors(intake.building), ...nicheTags];
  const notes: string[] = [];
  let score = 30;

  // Found by the founder's own search, with a specific reason (e.g. backed a company like theirs).
  if (t.foundForYou) score += t.evidence?.length ? 20 : 12;

  const stagesKnown = t.stages.length < 4;
  if (intake.stage && !stagesKnown) {
    score += 4; // stages not published: no real signal either way
  } else if (intake.stage && t.stages.includes(intake.stage)) {
    score += 22;
    notes.push(`Backs companies at your stage (${STAGE_SHORT[intake.stage]})`);
  } else if (intake.stage) {
    score -= 12;
    notes.push(`Usually prefers a different stage than yours (${STAGE_SHORT[intake.stage]})`);
  }

  const overlap = [...new Set(t.sectors.filter((s) => sectors.some((x) => x === s || (x.length > 3 && s.includes(x)) || (s.length > 3 && x.includes(s)))))];
  if (overlap.length) {
    score += 12 + overlap.length * 4;
    notes.push(`Focus overlaps with yours (${overlap.join(", ").replace(/_/g, " ")})`);
  } else if (t.sectors.includes("generalist")) {
    score += 4;
    notes.push("Generalist: open to most sectors");
  } else {
    score -= 10;
  }

  if (t.requiresUkLtd && intake.status !== "uk_ltd") {
    score -= intake.status === "pre_inc" ? 10 : 20;
    notes.push("Needs a UK Ltd company first");
  }
  if (t.seis && intake.status === "uk_ltd") {
    score += 5;
    if (t.kind === "angel") notes.push("Invests via SEIS, so your tax relief is a selling point");
  }

  const ask = intake.ask || 50000;
  if (t.chequeMax === 0) {
    // amount not published: no credit, no penalty
  } else if (ask >= t.chequeMin * 0.6 && ask <= t.chequeMax * 2.5) {
    score += ask >= t.chequeMin && ask <= t.chequeMax ? 11 : 6;
    notes.push(`Typical cheque (${formatGBP(t.chequeMin)}–${formatGBP(t.chequeMax)}) suits your ${formatGBP(ask)} ask`);
  } else {
    score -= 8;
  }

  if (primary && KIND_FOR_BUCKET[primary].includes(t.kind)) score += 10;
  else if (secondary && KIND_FOR_BUCKET[secondary].includes(t.kind)) score += 5;
  if (primary === "revenue_first" && t.id === "vc-05") score += 10;

  if (isLiked(t, intake.prefs)) score += 10;

  const match = Math.max(35, Math.min(97, Math.round(score)));
  return { ...t, match, fitNotes: notes.slice(0, 3) };
}

export function rankTargets(targets: Target[], intake: Intake, primary?: BucketId, secondary?: BucketId, nicheTags: string[] = []): Target[] {
  return targets
    .map((t) => scoreTarget(t, intake, primary, secondary, nicheTags))
    .sort((a, b) => (b.match ?? 0) - (a.match ?? 0));
}
