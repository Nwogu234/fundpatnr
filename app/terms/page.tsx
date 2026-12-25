import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail, Section } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      updated="4 December 2026"
      intro="These terms apply when you use fundpatnr.com. By using FundPatnr you agree to them. They're written to be read, so please do."
    >
      <Section heading="What FundPatnr is">
        <p>
          FundPatnr is a tool that helps founders understand which kinds of funding fit their project, find backers and programmes that may fit, and prepare their own messages and applications. You decide who to contact and what to send.
        </p>
      </Section>

      <Section heading="Guidance, not advice">
        <p>
          FundPatnr gives practical, general guidance. It is not regulated financial, investment, tax or legal advice, and it doesn&apos;t recommend any particular investment. For decisions that matter, such as tax-relief schemes, company structure or the rules on inviting people to invest, check with a qualified adviser.
        </p>
        <p>We can&apos;t promise that you&apos;ll raise money, or that any backer or programme will respond.</p>
      </Section>

      <Section heading="Listings can be wrong">
        <p>
          We gather information about investors, funds and grants from public sources and show where it came from when we can. Details change, so check every name, amount and deadline on the funder&apos;s own site before you rely on it. Example profiles marked as illustrative are not real people or organisations.
        </p>
      </Section>

      <Section heading="Your responsibilities">
        <ul className="list-disc space-y-2 pl-5">
          <li>Give accurate information about yourself and your project, and don&apos;t claim traction you don&apos;t have.</li>
          <li>You&apos;re responsible for the messages you approve and send, including following the law where you and the recipient are, such as data-protection, marketing and financial-promotion rules.</li>
          <li>Respect anyone who asks not to be contacted. Don&apos;t use FundPatnr to send spam, harass anyone, or collect data for other purposes.</li>
          <li>Keep your sign-in email secure. Your workspace is for you and your team.</li>
        </ul>
      </Section>

      <Section heading="Your content">
        <p>
          What you write in FundPatnr stays yours. You let us store and process it only to run the service for you, including sending it to our AI provider to draft and improve your materials.
        </p>
      </Section>

      <Section heading="Paid plans">
        <p>
          If you upgrade, the price and what&apos;s included are shown before you pay. You can cancel at any time; your plan stays active until the end of the period you&apos;ve paid for.
        </p>
      </Section>

      <Section heading="Availability and liability">
        <p>
          We work hard to keep FundPatnr running and accurate, but we provide it &ldquo;as is&rdquo; and can&apos;t guarantee it will always be available or error-free. To the extent the law allows, we aren&apos;t liable for indirect losses, or for decisions you make based on the service. Nothing in these terms limits liability that can&apos;t be limited by law.
        </p>
        <p>We may suspend accounts that break these terms or put other people at risk.</p>
      </Section>

      <Section heading="Changes and law">
        <p>
          We may update these terms; if a change matters, we&apos;ll tell signed-in users. These terms are governed by the laws of England and Wales. Questions: <Mail />. See also our <Link className="font-medium text-ink underline underline-offset-2" href="/privacy">privacy policy</Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
