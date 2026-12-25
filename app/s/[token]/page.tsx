import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { SharedView } from "@/components/shared-document";
import { loadShared } from "@/lib/documents-db";

export const dynamic = "force-dynamic";

/** Link holders only: never in search results, and the address isn't passed on to sites they click through to. */
export const metadata: Metadata = { title: "Shared document", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doc = await loadShared(token).catch(() => null);
  if (doc) return <SharedView token={token} doc={doc} />;
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
      <Logo />
      <h1 className="mt-8 font-display text-2xl font-semibold tracking-tight">This link isn&apos;t on</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-600">The founder may have switched it off, or part of the address is missing. Ask them for a new link.</p>
    </main>
  );
}
