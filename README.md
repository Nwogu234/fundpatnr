# FundPatnr

**Your AI funding partner—from grounding your feet to getting in front of the right backers.**

FundPatnr is a founder workspace that explains funding in plain English, scouts the 2–5 right-fit investors, first-time angels or grants, builds a pitch and grant pack from proven templates, and runs outreach and applications from one queue.

Built with Next.js (App Router), TypeScript, Tailwind CSS, Postgres (Neon) and Auth.js. **It runs with zero API keys**: every integration has a demo fallback, so you can deploy first and connect services later.

---

## The modules

| # | Module | Where | What it does |
|---|--------|-------|--------------|
| 1 | Ground Your Feet intake | `/workspace` | 4 plain questions → briefing on the best funding route (SEIS angels, grants, micro-VC or revenue-first), why it fits, and a "What you have vs. What you're missing" checklist. |
| 2 | Live Investor & Grant Scout | `/workspace/scout` | Ranked angels, micro-VCs and grants with match %, cheque/grant size, thesis and timing fit, contact channel and **+ Add to Campaign**. **Scout Fresh Targets** calls `SCOUT_WEBHOOK_URL`, with instant fallback results. |
| 3 | Template Vault & Pitch Pack | `/workspace/pitch` | Cold emails, LinkedIn openers, 1-page memo, follow-ups, grant summary; editable 10-slide pitch pack and tailored grant answers; one-click copy and print/PDF export. |
| 3b | Documents | `/workspace/documents` | One private folder per business: the summary, deck and grant answers plus uploads (stored in Postgres, 4 MB each) or links. Each has its own share link at `/s/<token>`, off until the founder switches it on. Needs accounts. |
| 4 | Outreach | `/workspace/outreach` | For investors only. FundPatnr drafts the message, the founder sends it from their own Gmail, Outlook or mail app (or pastes it on a website or LinkedIn), and the page groups people by whose move it is: Investors who replied / Messages to send / Sent, no reply yet / Investors who said no. |
| 5 | Apply | `/workspace/apply` | For anything with a form: grants, accelerators, prizes, public funding. Every answer drafted, a checklist, then the founder pastes and submits on the funder's site. `lib/reach.ts` decides which page a target belongs to. |
| 6 | Deep research (Pro) | `/workspace/scout/research` | For a founder's best few matches: reads the funder's pages and what others say, keeps only facts whose exact words are on the page, then plans how to approach and meet them, how to arrange the application or deck, and where the founder's own story meets what they care about. Messages, applications and decks use it. Limits are in `lib/research.ts`; test cases run at `/api/dev/research-eval` on previews. |
| 7 | Design & monetisation gate | everywhere | Ink `#0F172A` / off-white `#F8FAFC` / emerald `#10B981` UI. Free: briefing + top 3 matches + 3 exports. Pro (via `STRIPE_CHECKOUT_URL`): full list, unlimited exports, more applications. |

### Speaking instead of typing

Every text box written in words has a microphone button. Use `SpeakArea` and `SpeakInput` (`components/SpeakField.tsx`) in place of `<textarea>` and `<input>`; links, emails and numbers keep the plain `<input>`. It uses the browser's own speech recognition (`lib/use-dictation.ts`), so there is no key and no cost. iPhones and browsers without the feature are pointed to their own dictation.

### On a phone

`/workspace/talk` is a one-screen, voice-first version that installs to the home screen (`app/manifest.ts`, `public/sw.js`). Android uses the browser's speech recognition; iPhones use the keyboard's microphone, because Safari's version is unreliable in installed apps. Simple requests are answered in the browser (`lib/voice.ts`), the rest by Claude Haiku (`lib/voice-ai.ts`), capped a month by `VOICE_LIMITS`. Every spoken change is shown before it is saved, and can be undone. A document's web link only goes on after the founder agrees. The sign-in email carries a code as well as a link, because an installed iPhone app can't use a link that opens in Safari.

---

## Run locally

```bash
npm install
cp .env.example .env.local   # optional, all values may stay empty
npm run dev                  # http://localhost:3000
```

`npm run build && npm start` runs the production build.

Requires Node 18.18+ (Node 20 or 22 recommended).

---

## Deploy to Vercel

1. **Push the code to GitHub** (skip if it's already in a repo):
   ```bash
   cd fundpatnr
   git init && git add . && git commit -m "FundPatnr MVP"
   git branch -M main
   git remote add origin https://github.com/<you>/fundpatnr.git
   git push -u origin main
   ```
2. In Vercel: **Add New… → Project → Import** your `fundpatnr` repo. The framework is detected as Next.js; keep the default build settings.
3. Click **Deploy**. With no environment variables set, it goes live in demo mode.
4. Optional: add variables under **Project → Settings → Environment Variables** (see below), then **Redeploy**.

Alternatively, with the Vercel CLI: `npm i -g vercel && vercel` (then `vercel --prod`).

---

## Environment variables

All are optional. See `.env.example`.

| Variable | Used for | Without it |
|----------|----------|------------|
| `NEXT_PUBLIC_APP_URL` | Your deployed URL; sent to outreach workers as the status `callbackUrl`. | No callback URL is sent. |
| `DATABASE_URL` | Postgres connection string (Neon). Turns on accounts: sign-in, server-stored workspaces. Tables are created automatically. | Workspace is stored in the browser only (demo mode). |
| `AUTH_SECRET` | Auth.js secret (`openssl rand -base64 32`). | With a database but no secret, `/workspace` says sign-in isn't set up and the API returns 503. |
| `AUTH_RESEND_KEY` | Resend API key used to send the sign-in email. | Same as above. |
| `EMAIL_FROM` | Sender for the sign-in email, on a domain verified in Resend, e.g. `FundPatnr <login@yourdomain.com>`. | Same as above. |
| `ANTHROPIC_API_KEY` | Claude (`claude-opus-5-5`) writes the funding plan, the "why they fit" notes for the top 6 matches, and first emails / LinkedIn notes. Only for signed-in founders, capped at 15 calls an hour on Free and 60 on Pro (`ai_runs` table). Scores, ranking and the checklist stay rule-based. | The built-in rules write everything. Any Claude error or timeout also falls back to the rules. |
| `ADMIN_EMAILS` | Comma-separated sign-in emails that always get Pro without paying, plus much higher limits (300 Claude calls an hour, 50 live scouts an hour, 300 web searches, 40 deep researches a month and 10 "more like this" searches a day) so testing never gets stuck. They can also open the admin area at `/admin` (what came in, the search alarm, adding a grant by link, how far founders get and where they come from, which funders reply, costs and a stop button), and the alarm is emailed to them. Server-only, so no founder can make themselves an admin. | Nobody is an admin; everyone is on their paid plan. |
| `RADAR_INBOX_TOKEN` | Turns on the social media radar's address, `radar-<token>@INBOUND_DOMAIN`. Muse emails the funding it finds on Facebook, Instagram and Threads there; each find is checked on the funder's own site before it is saved. Use a long random word and never commit it. | No social media finds come in. |
| `RADAR_REQUESTS_TO` | The email address Muse reads for searches on request. The gardener sends it up to 5 a day of the kinds of business and countries founders searched for and the database lacks, never anything about a founder. Needs `AUTH_RESEND_KEY` and `EMAIL_FROM`. | Muse isn't asked; gaps are only noted. |
| `RADAR_DAILY_READS` | How many of Muse's finds have their page read by Claude each day, at about $0.001 each. 480 covers everything Muse can send in a day. | 60 a day; the rest are read on the following days. |
| `SCOUT_WEBHOOK_URL` | Live web scouting via Firecrawl / Perplexity / Make / n8n. | Built-in illustrative dataset, ranked by the matching engine. |
| `OUTREACH_WEBHOOK_URL` | Dispatches emails and applications to Instantly / Resend / a Playwright auto-apply worker. | Dispatch is simulated and items are marked sent. |
| `OUTREACH_WEBHOOK_SECRET` | Sent as `x-fundpatnr-secret` on dispatch; required on status callbacks. | Status callback route is disabled. |
| `STRIPE_CHECKOUT_URL` | Stripe Payment Link or Checkout URL for Pro. | Upgrade modal unlocks Pro locally ("demo mode"). |
| `STRIPE_WEBHOOK_SECRET` | Verifies `/api/stripe/webhook`, which sets the server-owned `plan` column. With accounts on, that column is the only source of Pro. | No one can be upgraded to Pro automatically (set `plan` by hand in the database). |

---

## Database and sign-in setup (Neon + Auth.js)

1. In your Vercel project, open **Storage → Create Database → Neon** (or create a project at neon.tech) and connect it. This sets `DATABASE_URL`.
2. Set `AUTH_SECRET` (`openssl rand -base64 32`).
3. In Resend, verify a sending domain, create an API key, and set `AUTH_RESEND_KEY` and `EMAIL_FROM`.
4. Redeploy. The tables in `db/schema.sql` are created on the first request. To create them up front instead, run `DATABASE_URL=... npm run db:migrate`.

With a database connected, `/workspace` asks the founder for their email and sends a sign-in link (Auth.js with the Resend provider, sessions stored in Postgres). Every API route checks the session with `auth()` and only touches businesses on the signed-in user's account. A `workspaceId` sent by the browser is ignored.

Tables:
- `users`, `sessions`, `accounts`, `verification_token`: Auth.js.
- `workspaces`: one JSON document per business. The founder's first business has `user_id` and the server-owned `plan`; their others (Pro, up to 3, see `BUSINESS_LIMITS` in `lib/limits.ts`) point at it with `parent_id`. Every usage limit is counted across the whole account. The browser names the open business in the `x-fundpatnr-business` header, which `requireWorkspace()` checks against the signed-in founder.
- `outreach_items`: one row per draft. The worker callback updates a single row, and a stale autosave never overwrites a newer status.
- `scout_runs`: used to rate-limit live scouting (2 an hour on Free, 5 on Pro).
- `outreach_events`: an audit log.
- `founder_proof`: lines of proof for "Why you" (`/workspace/why-you`). Rows with no `workspace_id` are about the founder and shared by all their businesses. Uploaded CVs and letters are read in memory and never stored.
- `why_back_you`: the written answer, one per business. The server adds both to the pitch pack, Apply and first-message prompts (`proofBlock` in `lib/proof-db.ts`).
- `proof_runs`: document reads and written answers, for the 30-day limits in `PROOF_LIMITS` (`lib/proof.ts`).

There is no row-level security: the database is only reachable from the server, and ownership is enforced in the API routes. `db/schema.sql` and `lib/schema.ts` hold the same SQL; `npm run db:check` confirms they match.

With no `DATABASE_URL`, everything stays in the browser (demo mode), as before.

---

## Stripe setup

1. In Stripe, create a **Payment Link** for your Pro price.
2. Under **After payment**, set the redirect to `https://<your-domain>/workspace?upgraded=1`.
3. Set `STRIPE_CHECKOUT_URL` to the Payment Link URL.

FundPatnr appends `client_reference_id=<workspace id>` (taken from the signed-in session) so the webhook can match payments to workspaces. The `?upgraded=1` return only tidies the URL and re-reads the plan; it never unlocks Pro by itself.

4. **Recommended for production:** in Stripe → Developers → Webhooks, add an endpoint `https://<your-domain>/api/stripe/webhook` for the `checkout.session.completed` event, and set its signing secret as `STRIPE_WEBHOOK_SECRET` (a database must be connected). The webhook sets `plan = 'pro'` on the paying workspace, and `/api/outreach` then checks that server-side plan before dispatching.

> Without the webhook, the `?upgraded=1` return unlocks Pro in the browser. That's fine for launch testing but can be spoofed, so turn on the webhook before you rely on revenue.

---

## Webhook contracts

### Scout: `SCOUT_WEBHOOK_URL`

FundPatnr sends:

```json
{
  "event": "scout.requested",
  "workspaceId": "uuid",
  "profile": {
    "founderName": "Alex Morgan", "companyName": "Physiobook",
    "building": "A booking app for independent physio clinics…",
    "stage": "prototype", "spend": "Hire a part-time developer…",
    "status": "uk_ltd", "location": "Leeds, UK", "ask": 50000,
    "sectors": ["health"], "primaryBucket": "grants", "secondaryBucket": "seis_angels"
  },
  "want": { "angels": true, "microVcs": true, "grants": true, "limit": 15 }
}
```

Respond within 45 seconds with `{ "results": [...] }` (or a bare array). Each result can include:

```json
{
  "kind": "angel | micro_vc | grant",
  "name": "…", "org": "…",
  "chequeMin": 25000, "chequeMax": 100000,
  "stages": ["prototype", "live"], "sectors": ["health", "ai"],
  "requiresUkLtd": true, "seis": true,
  "channel": "Direct Cold Email | Application Portal | Warm Intro / LinkedIn",
  "contact": "email or portal URL",
  "thesis": "plain-English thesis", "timing": "why now",
  "match": 87
}
```

Missing fields get sensible defaults. If you omit `match`, FundPatnr scores it. On error, timeout or empty results, the built-in matches are shown with a notice.

**n8n / Make recipe:** Webhook trigger → Perplexity or Firecrawl search ("UK angel investors pre-seed {sectors} {stage}", "Innovate UK open competitions {sectors}") → LLM step that extracts the JSON shape above → Respond to Webhook.

### Outreach: `OUTREACH_WEBHOOK_URL`

> Not used by the app today. `POST /api/outreach` still accepts this, but no screen calls it: founders send from their own email.

```json
{
  "event": "outreach.launch",
  "workspaceId": "uuid",
  "founder": { "name": "Alex Morgan", "company": "Physiobook" },
  "callbackUrl": "https://your-app/api/outreach/status",
  "items": [
    { "id": "out-…", "type": "email | linkedin | application", "mode": "review | autopilot",
      "to": "email or portal URL", "targetName": "…", "targetOrg": "…",
      "subject": "…", "body": "…" }
  ]
}
```

Header: `x-fundpatnr-secret: <OUTREACH_WEBHOOK_SECRET>`.

Respond `2xx`. Optionally return `{ "results": [{ "id": "out-…", "status": "sent" }] }` to mark items sent immediately (or `"failed"` with an `"error"` to hand one back); otherwise they stay **Queued** until your worker calls back.

If the worker returns a non-2xx status, throws, or times out (20s), nothing is queued: the items go back to **Draft** with the error shown, so the founder can retry straight away.

### Status callback: `POST /api/outreach/status`

Requires `DATABASE_URL` and `OUTREACH_WEBHOOK_SECRET`.

```bash
curl -X POST https://your-app/api/outreach/status \
  -H "content-type: application/json" \
  -H "x-fundpatnr-secret: $OUTREACH_WEBHOOK_SECRET" \
  -d '{"workspaceId":"…","itemId":"out-…","status":"replied"}'
```

`status` is one of `queued`, `sent`, `applied`, `replied`, `meeting`.

---

## About the demo data

`lib/seed.ts` is **illustrative only**. Angel and fund profiles are fictional composites with `example.com` / placeholder contacts. Grant entries describe real *types* of UK schemes (Innovate UK competitions via the Innovation Funding Service, SBRI challenges, regional growth grants, SEIS Advance Assurance), but rounds open and close, so amounts and timing are typical ranges, not a live listing. Connect `SCOUT_WEBHOOK_URL` for live, verified results. FundPatnr gives practical guidance, not regulated financial or tax advice.

---

## Project structure

```
app/
  page.tsx                     Landing page
  workspace/
    layout.tsx                 Workspace shell (nav, upgrade modal, state)
    page.tsx                   1. Ground Your Feet intake + briefing
    scout/page.tsx             2. Investor & grant scout
    pitch/page.tsx             3. Template vault, pitch pack, grant answers
    outreach/page.tsx          4. Messages to investors
    apply/page.tsx             5. Grant and programme applications
  api/
    config/                    Which integrations are live
    scout/                     Scout webhook + fallback ranking
    outreach/                  Campaign dispatch
    outreach/status/           Worker status callback
    workspace/                 Workspace load/save for the signed-in founder
    checkout/                  Stripe checkout URL
    stripe/webhook/            Stripe webhook → marks workspace Pro
    auth/[...nextauth]/        Auth.js sign-in routes
components/                    Shell, upgrade modal, UI bits
lib/
  briefing.ts                  Plain-English funding route engine
  matching.ts                  Explainable match scoring
  templates.ts                 Template vault, pitch slides, grant answers
  seed.ts                      Illustrative demo dataset
  store.tsx                    Client workspace state (localStorage + server sync)
  server.ts                    Server env, Postgres pool, auto schema
db/schema.sql                  Database schema (also in lib/schema.ts)
auth.ts                        Auth.js config (Resend magic link, Postgres sessions)
```
