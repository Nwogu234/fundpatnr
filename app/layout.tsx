import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "FundPatnr · Your AI funding partner", template: "%s · FundPatnr" },
  description:
    "Your AI funding partner—from grounding your feet to getting in front of the right backers. Plain-English funding briefings, 2–5 right-fit investors and grants, proven pitch templates and automated outreach.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
