# FundPatnr

**Your AI funding partner—from grounding your feet to getting in front of the right backers.**

FundPatnr is a founder workspace that explains funding in plain English, scouts the 2–5 right-fit investors, first-time angels or grants, builds a pitch and grant pack from proven templates, and runs outreach and applications from one queue.

Built with Next.js (App Router), TypeScript, Tailwind CSS and Supabase. **It runs with zero API keys**: every integration has a demo fallback, so you can deploy first and connect services later.

---

## The 5 modules

| # | Module | Where | What it does |
|---|--------|-------|--------------|
| 1 | Ground Your Feet intake | `/workspace` | 4 plain questions → briefing on the best funding route (SEIS angels, grants, micro-VC or revenue-first), why it fits, and a "What you have vs. What you're missing" checklist. |
| 2 | Live Investor & Grant Scout | `/workspace/scout` | Ranked angels, micro-VCs and grants with match %, cheque/grant size, thesis and timing fit, contact channel and **+ Add to Campaign**. **Scout Fresh Targets** calls `SCOUT_WEBHOOK_URL`, with instant fallback results. |
| 3 | Template Vault & Pitch Pack | `/workspace/pitch` | Cold emails, LinkedIn openers, 1-page memo, follow-ups, grant summary; editable 10-slide pitch pack and tailored grant answers; one-click copy and print/PDF export. |
| 4 | Outreach & Auto-Apply Queue | `/workspace/outreach` | Editable drafts, readiness checks, **Review Before Send** / **Auto-Pilot**, **Launch Campaign** → `OUTREACH_WEBHOOK_URL`, status `Draft → Queued → Sent / Applied → Reply / Meeting`. |
| 5 | Design & monetisation gate | everywhere | Ink `#0F172A` / off-white `#F8FAFC` / emerald `#10B981` UI. Free: briefing + top 3 matches + 3 exports. Pro (via `STRIPE_CHECKOUT_URL`): full list, unlimited exports, automated dispatch. |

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
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL. | Workspace is stored in the browser only. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon key for magic-link sign-in. Required whenever Supabase is configured. | With the URL set but no anon key, `/workspace` says sign-in isn't set up and the API returns 503. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key used by the API routes. **Never expose it to the browser.** | Same as above. |
| `SCOUT_WEBHOOK_URL` | Live web scouting via Firecrawl / Perplexity / Make / n8n. | Built-in illustrative dataset, ranked by the matching engine. |
| `OUTREACH_WEBHOOK_URL` | Dispatches emails and applications to Instantly / Resend / a Playwright auto-apply worker. | Dispatch is simulated and items are marked sent. |
| `OUTREACH_WEBHOOK_SECRET` | Sent as `x-fundpatnr-secret` on dispatch; required on status callbacks. | Status callback route is disabled. |
| `STRIPE_CHECKOUT_URL` | Stripe Payment Link or Checkout URL for Pro. | Upgrade modal unlocks Pro locally ("demo mode"). |
| `STRIPE_WEBHOOK_SECRET` | Verifies `/api/stripe/webhook`, which sets the server-owned `plan` column. With Supabase, that column is the only source of Pro. | No one can be upgraded to Pro automatically (set `plan` by hand in Supabase). |

---

## Supabase setup

1. Create a project at supabase.com.
2. Open **SQL Editor** and run `supabase/migrations/0001_fundpatnr.sql`, then `supabase/migrations/0002_hardening.sql`.
3. Copy **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`, the **anon** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY` and the **service_role** key → `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API).
4. Under **Authentication → URL Configuration**, set the Site URL to your domain and add `https://<your-domain>/auth/callback` to the redirect URLs. Email magic links are on by default.

When Supabase is configured, `/workspace` asks the founder to sign in with an email link. Every API route checks the session with `supabase.auth.getUser()` and looks up the workspace owned by that user (`workspaces.user_id`). A `workspaceId` sent by the browser is ignored.

Tables:
- `workspaces`: one JSON document per founder, plus the owner (`user_id`) and a server-owned `plan` column.
- `outreach_items`: one row per draft. The worker callback updates a single row, so it can't overwrite other changes.
- `scout_runs`: used to rate-limit live scouting (2 an hour on Free, 5 on Pro).
- `outreach_events`: an audit log.

RLS is on with no public policies; only the server routes (service role) can read or write, after checking the session.

> Workspaces created before `0002_hardening.sql` have no owner. See the comment at the end of that file to assign one.

With no Supabase variables set, everything stays in the browser (demo mode), as before.

---

## Stripe setup

1. In Stripe, create a **Payment Link** for your Pro price.
2. Under **After payment**, set the redirect to `https://<your-domain>/workspace?upgraded=1`.
3. Set `STRIPE_CHECKOUT_URL` to the Payment Link URL.

FundPatnr appends `client_reference_id=<workspace id>` (taken from the signed-in session) so the webhook can match payments to workspaces. The `?upgraded=1` return only tidies the URL and re-reads the plan; it never unlocks Pro by itself.

4. **Recommended for production:** in Stripe → Developers → Webhooks, add an endpoint `https://<your-domain>/api/stripe/webhook` for the `checkout.session.completed` event, and set its signing secret as `STRIPE_WEBHOOK_SECRET` (Supabase must be connected). The webhook sets `plan = 'pro'` on the paying workspace, and `/api/outreach` then checks that server-side plan before dispatching.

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

Requires Supabase and `OUTREACH_WEBHOOK_SECRET`.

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
    outreach/page.tsx          4. Outreach & auto-apply queue
  api/
    config/                    Which integrations are live
    scout/                     Scout webhook + fallback ranking
    outreach/                  Campaign dispatch
    outreach/status/           Worker status callback
    workspace/                 Supabase persistence
    checkout/                  Stripe checkout URL
    stripe/webhook/            Stripe webhook → marks workspace Pro
components/                    Shell, upgrade modal, UI bits
lib/
  briefing.ts                  Plain-English funding route engine
  matching.ts                  Explainable match scoring
  templates.ts                 Template vault, pitch slides, grant answers
  seed.ts                      Illustrative demo dataset
  store.tsx                    Client workspace state (localStorage + Supabase sync)
  server.ts                    Server env + Supabase client
supabase/migrations/           Database schema
```
