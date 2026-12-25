import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter-tight";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "FundPatnr · Your AI funding partner", template: "%s · FundPatnr" },
  description:
    "Your AI funding partner—from grounding your feet to getting in front of the right backers. It reads what you already have online, tells you which money fits and in what order, who fits, and what to send them.",
  applicationName: "FundPatnr",
  appleWebApp: { capable: true, title: "FundPatnr", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#F8FAFC" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
