"use client";

import { useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import { PartnerMark, PartnerNote } from "@/components/partner";
import { getBrowserSupabase } from "@/lib/supabase-browser";
import { useWorkspace } from "@/lib/store";

const SIGNIN_ERRORS: Record<string, string> = {
  expired: "That link has expired or was already used. I'll send you a fresh one.",
  missing: "That link was incomplete. Ask for a new one below.",
  "not-configured": "Sign-in isn't set up on this server yet.",
};

/** Magic-link sign-in gate shown on /workspace when Supabase is configured. */
export function SignIn() {
  const { config } = useWorkspace();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(() => {
    if (!config.auth) return "Sign-in isn't set up on this server yet. Add NEXT_PUBLIC_SUPABASE_ANON_KEY.";
    if (typeof window === "undefined") return null;
    const reason = new URLSearchParams(window.location.search).get("signin");
    return reason ? SIGNIN_ERRORS[reason] ?? "Sign-in didn't work. Try again." : null;
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!config.auth) {
      setError("Sign-in isn't set up on this server yet. Add NEXT_PUBLIC_SUPABASE_ANON_KEY.");
      setState("error");
      return;
    }
    setState("sending");
    setError(null);
    const { error: err } = await getBrowserSupabase(config.auth.url, config.auth.anonKey).auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/workspace` },
    });
    if (err) {
      setError(err.message);
      setState("error");
    } else {
      setState("sent");
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto w-full max-w-6xl px-5 py-4 sm:px-8">
        <Logo />
      </header>
      <main className="anim-rise mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-24">
        <PartnerMark size={40} state={state === "sending" ? "thinking" : state === "sent" ? "cheer" : "idle"} className="rounded-xl" />
        <h1 className="mt-6 font-display text-[34px] font-semibold leading-tight tracking-tight">
          {state === "sent" ? "Check your inbox." : "Sign in to your workspace."}
        </h1>
        {state === "sent" ? (
          <p className="mt-3 text-[15px] leading-relaxed text-ink-600">
            I&apos;ve sent a sign-in link to <strong className="font-medium text-ink">{email.trim()}</strong>. Open it on this device and you&apos;ll land straight back here. No password needed.
          </p>
        ) : (
          <>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-600">
              Your plan, backers and drafts are saved to your account, so only you can see them. Enter your email and I&apos;ll send you a link.
            </p>
            <form onSubmit={submit} className="mt-6 space-y-3">
              <label htmlFor="signin-email" className="sr-only">Email address</label>
              <input
                id="signin-email"
                type="email"
                required
                autoComplete="email"
                className="input"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button type="submit" className="btn-primary w-full" disabled={state === "sending"}>
                {state === "sending" ? "Sending…" : "Email me a sign-in link"}
              </button>
            </form>
          </>
        )}
        {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
        {state === "sent" && (
          <button className="btn-ghost mt-6 self-start" onClick={() => setState("idle")}>Use a different email</button>
        )}
        <PartnerNote className="mt-8">I only use your email to sign you in. Nothing gets sent to investors until you say so.</PartnerNote>
      </main>
    </div>
  );
}
