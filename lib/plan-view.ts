import "server-only";
import type { WorkspaceAccess } from "./auth";
import { FREE_MATCH_LIMIT } from "./limits";
import type { Target } from "./types";

/**
 * Free accounts get full details for their top matches only. The rest keep their
 * score, type, cheque range and why they fit (so the founder sees what Pro unlocks)
 * but not who they are, their sources or how to reach them. Demo mode has no server-side plan, so it is untouched.
 */
export function forPlan(access: WorkspaceAccess, results: Target[]): Target[] {
  if (access.mode !== "auth" || access.plan === "pro") return results;
  return results.map((t, i) =>
    i < FREE_MATCH_LIMIT
      ? t
      : {
          ...t, name: "Hidden match", org: "Included in Pro", contact: "", thesis: "Upgrade to see who this is and how to reach them.", timing: "",
          fitNotes: undefined, notesBy: undefined, values: undefined, sourceUrl: undefined,
          // The reason stays visible (it's what makes the list worth unlocking); links and names don't.
          why: t.why?.map((w) => w.replaceAll(t.name, "This investor")),
          evidence: t.evidence?.map((e) => ({ label: e.label })),
        },
  );
}
