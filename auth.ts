import PostgresAdapter from "@auth/pg-adapter";
import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import { db, env } from "@/lib/server";

/**
 * Auth.js (NextAuth v5) with an email magic link sent through Resend.
 * Users and sessions live in the same Postgres (Neon) database as the app.
 * Configured lazily so demo mode (no DATABASE_URL) never needs any of it.
 */
export const { handlers, auth, signOut } = NextAuth(() => {
  const pool = db();
  return {
    adapter: pool ? PostgresAdapter(pool) : undefined,
    providers: pool ? [Resend({ apiKey: env.resendKey, from: env.emailFrom })] : [],
    secret: env.authSecret || undefined,
    session: { strategy: "database", maxAge: 30 * 24 * 60 * 60 },
    trustHost: true,
    pages: { signIn: "/workspace", verifyRequest: "/workspace", error: "/workspace" },
    callbacks: {
      // Only expose what the app needs: never the raw session token.
      session: ({ session, user }) => ({
        expires: session.expires,
        user: { id: user.id, email: user.email, name: user.name, image: user.image },
      }) as typeof session,
    },
  };
});
