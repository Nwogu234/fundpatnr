"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/** Browser Supabase client for magic-link sign-in. Session is kept in cookies the API routes can read. */
export function getBrowserSupabase(url: string, anonKey: string) {
  if (!client) client = createBrowserClient(url, anonKey);
  return client;
}
