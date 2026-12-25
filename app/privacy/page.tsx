import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail, Section } from "@/components/LegalPage";
import { policyDate, PRIVACY } from "@/lib/policy";

export const metadata: Metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      updated={policyDate(PRIVACY.version)}
      intro="This explains what FundPatnr collects, why, who helps us run the service, and the choices you have. We keep it short and plain on purpose. If anything is unclear, email us."
    >
      <Section heading="Who we are">
        <p>
          FundPatnr (&ldquo;we&rdquo;) runs fundpatnr.com and is the controller of the personal data described here. Contact us at <Mail /> about anything in this policy.
        </p>
      </Section>

      <Section heading="What we collect from founders">
        <ul className="list-disc space-y-2 pl-5">
          <li><strong className="text-ink">Your email address</strong>, so we can send you a sign-in link and code, and keep your workspace private to you.</li>
          <li><strong className="text-ink">What you tell us about your project</strong>: your answers to the plan questions (what you&apos;re building, stage, location, how much you want to raise), what you say you stand for, and anything you write or edit in your workspace, such as drafts and pitch answers. If you have more than one business, we keep this for each one.</li>
          <li><strong className="text-ink">Facts about you</strong>, if you add them on the &ldquo;Why invest in you&rdquo; page: things you&apos;ve done, and words other people have written about you. When you upload a CV, letter or portfolio, Claude reads it once to suggest lines from it. We don&apos;t keep the file or its full text, only the lines you choose to save and the file&apos;s name. Only you can see them in FundPatnr, you can edit or remove any of them at any time, and they are used only in documents and messages written for you.</li>
          <li><strong className="text-ink">Copies of outreach emails and replies</strong>, only when you send from your own email with FundPatnr&apos;s hidden copy (Bcc) in place, or forward a reply to your FundPatnr address. We use them to mark what was sent and to sort replies; Claude reads a forwarded reply to say what kind it is. If a backer asks not to be contacted, we record that so no founder on FundPatnr drafts to them again.</li>
          <li><strong className="text-ink">Files you add to Documents</strong>, such as certificates, forecasts and letters. They are private to you: no page or admin screen in FundPatnr shows them to anyone else, and Claude doesn&apos;t read them. If you switch on a share link, anyone who has that link can open that one document until you switch it off, and we count how many times it was opened. Deleting a file removes it from our live database straight away; backups clear within 30 days.</li>
          <li><strong className="text-ink">Usage records</strong> we need to run the service fairly: when you run a search, generate a draft or send outreach, and whether it worked.</li>
          <li><strong className="text-ink">What you speak</strong>, as text only. When you press a microphone button or talk to the phone app, your browser or your phone&apos;s keyboard turns your speech into words before it reaches us, so we never receive or store a recording. Some do this on their maker&apos;s servers: Chrome, for example, sends the sound to Google. Words you speak into a text box are then treated like anything else you type. On the Talk screen we use them to answer you or prepare a change, and we don&apos;t keep a transcript.</li>
          <li><strong className="text-ink">Which steps you&apos;ve reached</strong>, such as having a plan or starting a pitch deck, and when you were last active. The FundPatnr team looks at this, next to your email address, to see where people get stuck and fix it. We don&apos;t read what you wrote to do this.</li>
          <li><strong className="text-ink">The country you sign in from</strong>, which our host works out from your connection. We keep the country and the dates, not your IP address or your town.</li>
          <li><strong className="text-ink">How you heard about us</strong>, if you choose to tell us.</li>
          <li><strong className="text-ink">Totals across founders</strong>, such as how much has been applied for, which funders reply, and which kinds of business have little funding open to them. The team sees totals here, not names.</li>
          <li><strong className="text-ink">Payment status</strong>, if you upgrade. Card details go straight to our payment provider; we never see or store them.</li>
        </ul>
        <p>We don&apos;t sell your data, and we don&apos;t use it for advertising.</p>
      </Section>

      <Section heading="Why we use it, and our legal basis">
        <ul className="list-disc space-y-2 pl-5">
          <li>To provide the service you signed up for: your funding plan, matches, drafts and outreach (performance of a contract).</li>
          <li>To keep the service secure, prevent abuse, fix problems, see where people get stuck and where founders come from (legitimate interests).</li>
          <li>To meet legal obligations, such as keeping payment records (legal obligation).</li>
        </ul>
      </Section>

      <Section heading="Investors, funders and programmes listed in FundPatnr">
        <p>
          To help founders find funding, we collect publicly available, business-related information about investors, funds, grant bodies and programmes: for example what they invest in, typical amounts, recent deals and the contact route they publish. Where this includes a named person, we rely on legitimate interests, we keep only what is relevant to funding, and we record where each fact came from.
        </p>
        <p>
          Founders can also save a recommendation somebody gave them, with that person&apos;s name and role. We ask founders to name only people who are happy to be named. If that&apos;s you and you want it removed, email <Mail />.
        </p>
        <p>
          If you are listed and want your details corrected, or want us to stop founders contacting you through FundPatnr, email <Mail />. We will act on it promptly, and an opt-out applies to every founder on the service.
        </p>
      </Section>

      <Section heading="Who helps us run FundPatnr">
        <p>We use a small number of providers, each only for the job described:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong className="text-ink">Vercel</strong>: hosts the website and runs the app.</li>
          <li><strong className="text-ink">Neon</strong>: our database, hosted in London.</li>
          <li><strong className="text-ink">Resend</strong>: sends sign-in emails and receives the hidden copies and forwarded replies described above.</li>
          <li><strong className="text-ink">Anthropic (Claude)</strong>: the AI that writes your plan, match notes and drafts. It receives your project answers, what you type or speak into most writing boxes when you finish with one (to correct the grammar and wording), what you say you stand for, the facts you&apos;ve saved about yourself, any CV, letter or portfolio you ask it to read, replies you forward and the words of your requests on the Talk screen, to do that. Anthropic does not use this data to train its models.</li>
          <li><strong className="text-ink">Web search and page-reading services</strong> (Exa, Tavily, Serper, SerpApi, Jina and Firecrawl): find and open public web pages for you. They receive the words of a search, such as your kind of business and where you are, or the address of a page to open, which can be your own website if you give it to us. We don&apos;t send them your email address.</li>
          <li><strong className="text-ink">Companies House</strong>: the UK company register. It receives the company name or number you ask us to look up.</li>
          <li><strong className="text-ink">Stripe</strong>: takes payments, if you upgrade.</li>
        </ul>
        <p>Some of these providers process data outside the UK. Where they do, we rely on the legal safeguards UK law requires for international transfers.</p>
      </Section>

      <Section heading="Cookies">
        <p>
          We use one essential cookie to keep you signed in. We also keep a copy of your workspace in your own browser&apos;s storage, so pages open quickly, along with small settings such as which business you have open. Signing out clears the copy of your workspace from that browser. We don&apos;t use advertising or tracking cookies.
        </p>
      </Section>

      <Section heading="How long we keep it">
        <p>
          We keep your account and workspace while you use FundPatnr. If you take a business off your account, we keep it so you can bring it back; email us if you want it deleted. If you ask us to delete your account, we delete your workspace and email within 30 days, except records we must keep by law (such as payment records).
        </p>
      </Section>

      <Section heading="Your rights">
        <p>
          You can ask to see, correct, export or delete your data, object to how we use it, or ask us to limit its use. Email <Mail /> and we&apos;ll reply within one month. If you&apos;re unhappy with how we handle your data, you can complain to the UK Information Commissioner&apos;s Office at ico.org.uk.
        </p>
      </Section>

      <Section heading="Changes">
        <p>
          If we change this policy in a way that matters, we&apos;ll update the date above and tell signed-in users. See also our <Link className="font-medium text-ink underline underline-offset-2" href="/terms">terms of use</Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
