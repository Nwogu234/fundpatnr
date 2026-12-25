"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import { PartnerMark, PartnerNote } from "@/components/partner";
import { signIn } from "next-auth/react";
import { useWorkspace } from "@/lib/store";

// Auth.js sends errors back as /workspace?error=<code>.
const SIGNIN_ERRORS: Record<string, string> = {
  Verification: "That link or code didn't work. It may be mistyped, expired or already used. Ask for a fresh one below.",
  Configuration: "Sign-in isn't set up properly on this server yet.",
  EmailSignin: "I couldn't send the email. Check the address and try again.",
};
const NOT_READY = "Sign-in isn't set up on this server yet. Add AUTH_SECRET, AUTH_RESEND_KEY and EMAIL_FROM.";

/** Magic-link sign-in gate shown on /workspace when accounts are on (a database is connected). */
export function SignIn() {
  const { config } = useWorkspace();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(() => {
    if (!config.signInReady) return NOT_READY;
    if (typeof window === "undefined") return null;
    const reason = new URLSearchParams(window.location.search).get("error");
    return reason ? SIGNIN_ERRORS[reason] ?? "Sign-in didn't work. Try again." : null;
  });

  // Remembered only until the app closes, so a mistyped code doesn't mean typing the email again.
  useEffect(() => {
    try { setEmail(sessionStorage.getItem("fundpatnr.email") ?? ""); } catch { /* storage unavailable */ }
  }, []);

  /** Where to land after signing in: the page they were on. */
  const back = () => {
    const here = window.location.pathname.startsWith("/workspace") ? window.location.pathname : "/workspace";
    try {
      // A mistyped code always comes back to /workspace?error=, so remember where they started.
      if (new URLSearchParams(window.location.search).has("error")) return sessionStorage.getItem("fundpatnr.back") || here;
      sessionStorage.setItem("fundpatnr.back", here);
    } catch { /* storage unavailable */ }
    return here;
  };

  function submitCode(e: FormEvent) {
    e.preventDefault();
    const token = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (token.length !== 8) {
      setError("The code is 8 letters and numbers, like ABCD-2345.");
      return;
    }
    setChecking(true);
    const q = new URLSearchParams({ token, email: email.trim().toLowerCase(), callbackUrl: window.location.origin + back() });
    window.location.assign(`/api/auth/callback/resend?${q}`);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!config.signInReady) {
      setError(NOT_READY);
      setState("error");
      return;
    }
    setState("sending");
    setError(null);
    try {
      const res = await signIn("resend", { email: email.trim(), redirect: false, redirectTo: back() });
      if (res?.error) {
        setError(SIGNIN_ERRORS[res.error] ?? "I couldn't send the email. Try again in a moment.");
        setState("error");
      } else {
        try { sessionStorage.setItem("fundpatnr.email", email.trim()); } catch { /* storage unavailable */ }
        setCode("");
        setState("sent");
      }
    } catch {
      setError("I couldn't reach the server. Check your connection and try again.");
      setState("error");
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
          <>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-600">
              I&apos;ve emailed <strong className="font-medium text-ink">{email.trim()}</strong>. Tap the button in it, or type the code here. On the phone app, use the code.
            </p>
            <form onSubmit={submitCode} className="mt-6 space-y-3">
              <label htmlFor="signin-code" className="sr-only">Sign-in code</label>
              <input
                id="signin-code"
                className="input text-center font-mono text-xl uppercase tracking-[0.2em]"
                placeholder="ABCD-2345"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={12}
                value={code}
                onChange={(e) => { setCode(e.target.value); setError(null); }}
              />
              <button type="submit" className="btn-primary w-full" disabled={checking || !code.trim()}>{checking ? "Signing in…" : "Sign in"}</button>
            </form>
          </>
        ) : (
          <>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-600">
              Your funding plan, funding matches and drafts are saved to your account, so only you can see them. Enter your email and I&apos;ll send you a link and a code. No password.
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
                {state === "sending" ? "Sending…" : "Email me"}
              </button>
            </form>
            <p className="mt-3 text-xs text-ink-400">
              By signing in you agree to our <Link href="/terms" className="underline underline-offset-2">terms</Link> and{" "}
              <Link href="/privacy" className="underline underline-offset-2">privacy policy</Link>.
            </p>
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
