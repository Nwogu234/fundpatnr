import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { AdminShell } from "@/components/admin";
import { isAdminEmail } from "@/lib/auth";
import { db, signInReady } from "@/lib/server";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Only emails in ADMIN_EMAILS get in. Every admin API route checks again for itself; this keeps the pages out of sight. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!db() || !signInReady()) notFound();
  const session = await auth();
  if (!session?.user) redirect("/workspace");
  if (!isAdminEmail(session.user.email)) notFound();
  return <AdminShell email={session.user.email!}>{children}</AdminShell>;
}
