import type { Metadata } from "next";
import { WorkspaceShell } from "@/components/WorkspaceShell";

export const metadata: Metadata = { title: "Founder workspace" };

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
