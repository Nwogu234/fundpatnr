import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { env, supabase } from "./server";

export const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/** Cookie-bound Supabase client that reads (and refreshes) the signed-in user's session. */
export async function authClient() {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, anonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* called from a context that can't set cookies; the browser client refreshes instead */
        }
      },
    },
  });
}

export type WorkspaceAccess =
  | { mode: "demo" }
  | { mode: "denied"; res: NextResponse }
  | { mode: "auth"; db: SupabaseClient; user: User; workspaceId: string; plan: "free" | "pro" };

/**
 * Resolves the caller's workspace from their verified Supabase session.
 * Demo mode (no Supabase configured) returns { mode: "demo" } and callers keep
 * their old localStorage behaviour. A workspaceId from the client is never trusted.
 */
export async function requireWorkspace(): Promise<WorkspaceAccess> {
  const db = supabase();
  if (!db) return { mode: "demo" };
  if (!anonKey) {
    return { mode: "denied", res: NextResponse.json({ error: "Sign-in isn't configured. Set NEXT_PUBLIC_SUPABASE_ANON_KEY." }, { status: 503 }) };
  }
  const { data, error } = await (await authClient()).auth.getUser();
  if (error || !data.user) {
    return { mode: "denied", res: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  }
  const user = data.user;

  const found = await db.from("workspaces").select("id, plan").eq("user_id", user.id).maybeSingle();
  if (found.error) return { mode: "denied", res: NextResponse.json({ error: found.error.message }, { status: 500 }) };
  let row = found.data as { id: string; plan: string } | null;

  if (!row) {
    const created = await db
      .from("workspaces")
      .insert({ id: crypto.randomUUID(), user_id: user.id, plan: "free", data: {} })
      .select("id, plan")
      .single();
    if (created.error) {
      // Two first requests can race on the unique user_id index: re-read the winner.
      const again = await db.from("workspaces").select("id, plan").eq("user_id", user.id).maybeSingle();
      if (!again.data) return { mode: "denied", res: NextResponse.json({ error: created.error.message }, { status: 500 }) };
      row = again.data as { id: string; plan: string };
    } else {
      row = created.data as { id: string; plan: string };
    }
  }

  return { mode: "auth", db, user, workspaceId: row.id, plan: row.plan === "pro" ? "pro" : "free" };
}
