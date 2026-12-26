import "server-only";

/** Same SQL as db/schema.sql (kept in sync by `npm run db:check`). Applied automatically by ensureSchema(). */
export const SCHEMA_SQL = `-- FundPatnr schema for plain Postgres (Neon or any Postgres 15+).
-- The app applies this automatically on first use (see lib/schema.ts, which
-- holds the same SQL). Every statement is idempotent, so it is safe to re-run.
-- Access control lives in the API routes: each route checks the Auth.js session
-- and only touches workspaces on the signed-in user's own account.

-- Auth.js tables (the shape @auth/pg-adapter expects).
create table if not exists users (
  id              serial primary key,
  name            varchar(255),
  email           varchar(255) unique,
  "emailVerified" timestamptz,
  image           text
);

create table if not exists accounts (
  id                  serial primary key,
  "userId"            integer not null references users(id) on delete cascade,
  type                varchar(255) not null,
  provider            varchar(255) not null,
  "providerAccountId" varchar(255) not null,
  refresh_token       text,
  access_token        text,
  expires_at          bigint,
  id_token            text,
  scope               text,
  session_state       text,
  token_type          text
);

create table if not exists sessions (
  id             serial primary key,
  "userId"       integer not null references users(id) on delete cascade,
  expires        timestamptz not null,
  "sessionToken" varchar(255) not null unique
);

create table if not exists verification_token (
  identifier text not null,
  expires    timestamptz not null,
  token      text not null,
  primary key (identifier, token)
);

-- One workspace per business. The founder's first has user_id; see parent_id at the end for the others.
create table if not exists workspaces (
  id          uuid primary key,
  user_id     integer unique references users(id) on delete cascade,
  plan        text not null default 'free' check (plan in ('free', 'pro')),
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists scout_runs (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  source        text not null check (source in ('live', 'demo')),
  result_count  int not null default 0,
  created_at    timestamptz not null default now()
);

create table if not exists outreach_events (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  item_id       text not null,
  status        text not null,
  source        text not null,
  error         text,
  created_at    timestamptz not null default now()
);

-- One row per outreach draft, so status updates touch a single row.
create table if not exists outreach_items (
  id            text primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  target_id     text,
  target_name   text,
  target_org    text,
  kind          text,
  channel       text,
  contact       text,
  subject       text,
  body          text,
  mode          text default 'review',
  approved      boolean default false,
  status        text default 'Draft',
  last_error    text,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

-- One row per Claude call, for the hourly limit.
create table if not exists ai_runs (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  kind          text not null,
  ok            boolean not null default true,
  created_at    timestamptz not null default now()
);

create index if not exists sessions_user_idx on sessions ("userId");
create index if not exists accounts_user_idx on accounts ("userId");
create index if not exists scout_runs_rate_idx on scout_runs (workspace_id, source, created_at desc);
create index if not exists outreach_events_workspace_idx on outreach_events (workspace_id, created_at desc);
create index if not exists outreach_items_workspace_idx on outreach_items (workspace_id, created_at);
create index if not exists ai_runs_rate_idx on ai_runs (workspace_id, created_at desc);

-- Grant applications a founder has started with "Apply with me". The free plan
-- covers one; app_key is the application's id.
create table if not exists applications_used (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  app_key       text not null,
  created_at    timestamptz not null default now(),
  primary key (workspace_id, app_key)
);

-- Documents: every paper a business needs for funding, in one folder. Each belongs to one business and
-- never shows in another. user_id is the owner, and what storage space is counted by.
create table if not exists documents (
  id            uuid primary key default gen_random_uuid(),
  user_id       integer not null references users(id) on delete cascade,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  kind          text not null,
  name          text not null,
  mime          text,
  size          int not null default 0,
  link_url      text,
  created_at    timestamptz not null default now()
);
create index if not exists documents_user_idx on documents (user_id, workspace_id, created_at desc);
-- The file itself, apart from its details so lists stay fast. Never read by anything except the
-- owner's own download and a share link the owner has switched on.
create table if not exists document_files (
  document_id   uuid primary key references documents(id) on delete cascade,
  bytes         bytea not null
);
-- Share links. Nothing is public without a row here with revoked_at empty. Switching a link off
-- sets revoked_at for good; switching sharing on again makes a new link, so old copies stay dead.
create table if not exists document_shares (
  token          text primary key,
  user_id        integer not null references users(id) on delete cascade,
  workspace_id   uuid not null references workspaces(id) on delete cascade,
  doc            text not null,
  views          int not null default 0,
  last_viewed_at timestamptz,
  created_at     timestamptz not null default now(),
  revoked_at     timestamptz
);
create unique index if not exists document_shares_active_idx
  on document_shares (workspace_id, doc) where revoked_at is null;

-- ============================================================-- Funding database (scout engine). Shared by every founder: one row per
-- real funder or programme, worldwide. Every claim we show is backed by a
-- row in facts (source URL, quote, date, confidence).
-- ============================================================
-- The kinds of money we track. A table, not a check, so we can add more.
create table if not exists funding_categories (
  slug         text primary key,
  label        text not null,
  description  text not null,
  sort_order   int not null default 0
);

insert into funding_categories (slug, label, description, sort_order) values
  ('angel',           'Angel investor',            'A person investing their own money.', 10),
  ('angel_network',   'Angel network or syndicate', 'A group of angels who invest together.', 20),
  ('vc',              'Venture capital fund',       'Pre-seed, seed and later-stage funds, including micro-VCs.', 30),
  ('tax_relief_fund', 'Tax-relief fund',            'Funds built around tax schemes such as SEIS/EIS (UK).', 40),
  ('corporate',       'Corporate or family office', 'Corporate venture arms, family offices and strategic investors.', 50),
  ('accelerator',     'Accelerator or studio',      'Programmes that give money, mentoring and a network, sometimes for equity.', 60),
  ('grant',           'Grant',                      'Non-dilutive money from governments, foundations and agencies.', 70),
  ('prize',           'Competition, prize or fellowship', 'Pitch competitions, challenge prizes and fellowships.', 80),
  ('public_finance',  'Public or development finance', 'Government loans, development banks and guarantee schemes.', 90),
  ('alternative',     'Loans, crowdfunding and credits', 'Revenue-based finance, crowdfunding, startup loans and cloud or software credits.', 100)
on conflict (slug) do nothing;

-- Every web page, API record or file we read. Facts point here.
create table if not exists sources (
  id            bigint generated always as identity primary key,
  url           text not null unique,
  domain        text not null,
  kind          text not null default 'web' check (kind in ('web', 'api', 'open_data', 'search', 'founder_upload')),
  provider      text,                     -- e.g. companies_house, 360giving, exa, jina
  http_status   int,
  content_hash  text,                     -- to skip pages that have not changed
  fetched_at    timestamptz,
  next_fetch_at timestamptz,
  created_at    timestamptz not null default now()
);

-- Organisations that give money: funds, networks, agencies, foundations, accelerators.
-- Geography is kept in three places, because a founder can live in one country,
-- register in another and sell in a third:
--   hq_country        where the funder is based
--   invests_in        countries where a company may be registered (empty = anywhere)
--   founder_countries where founders may live (empty = anywhere)
--   impact_markets    markets the money must serve (empty = any)
-- Countries are ISO 3166-1 alpha-2 codes (GB, US, NG, SA). Regions use codes
-- such as 'EU', 'AFRICA', 'MENA', 'GLOBAL'.
create table if not exists funders (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique,
  name              text not null,
  category          text not null references funding_categories(slug),
  website           text,
  summary           text,
  hq_country        text,
  invests_in        text[] not null default '{}',
  founder_countries text[] not null default '{}',
  impact_markets    text[] not null default '{}',
  sectors           text[] not null default '{}',
  stages            text[] not null default '{}',   -- idea, pre_seed, seed, series_a, growth
  cheque_currency   text,                           -- ISO 4217, as published
  cheque_min        numeric,
  cheque_max        numeric,
  cheque_min_usd    numeric,
  cheque_max_usd    numeric,
  cheque_min_gbp    numeric,
  cheque_max_gbp    numeric,
  takes_cold_pitches boolean,                       -- null = unknown
  how_to_apply      text,
  registry_ids      jsonb not null default '{}'::jsonb, -- e.g. {"companies_house":"01234567","sec_cik":"0001"}
  status            text not null default 'active' check (status in ('active', 'paused', 'closed', 'unknown')),
  trust_score       int not null default 0 check (trust_score between 0 and 100),
  last_verified_at  timestamptz,
  next_check_due    timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Calls with a deadline or an intake: grant rounds, accelerator cohorts, competitions.
create table if not exists programmes (
  id                uuid primary key default gen_random_uuid(),
  funder_id         uuid references funders(id) on delete cascade,
  slug              text not null unique,
  title             text not null,
  category          text not null references funding_categories(slug),
  url               text,
  summary           text,
  eligibility       text,
  invests_in        text[] not null default '{}',
  founder_countries text[] not null default '{}',
  impact_markets    text[] not null default '{}',
  sectors           text[] not null default '{}',
  stages            text[] not null default '{}',
  amount_currency   text,
  amount_min        numeric,
  amount_max        numeric,
  amount_min_usd    numeric,
  amount_max_usd    numeric,
  amount_min_gbp    numeric,
  amount_max_gbp    numeric,
  equity_taken      boolean,                        -- null = unknown
  opens_at          date,
  deadline          date,
  rolling           boolean not null default false,
  status            text not null default 'open' check (status in ('upcoming', 'open', 'closed', 'unknown')),
  trust_score       int not null default 0 check (trust_score between 0 and 100),
  last_verified_at  timestamptz,
  next_check_due    timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- People at funders, only from what they publish about themselves in a work
-- capacity (fund team pages, their own published profiles). Never scraped
-- from LinkedIn.
create table if not exists funder_people (
  id               uuid primary key default gen_random_uuid(),
  funder_id        uuid references funders(id) on delete cascade,
  name             text not null,
  role             text,
  country          text,
  sectors          text[] not null default '{}',
  public_profile   text,                            -- a link the person published themselves
  opted_out        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (funder_id, name)
);

-- Investments a funder has made, from public filings and announcements.
-- Used to prove a funder is active and what they really back.
create table if not exists deals (
  id               bigint generated always as identity primary key,
  funder_id        uuid not null references funders(id) on delete cascade,
  company_name     text not null,
  company_country  text,
  sector           text,
  round            text,
  currency         text,
  amount           numeric,
  amount_usd       numeric,
  announced_on     date,
  source_id        bigint references sources(id) on delete set null,
  created_at       timestamptz not null default now(),
  unique nulls not distinct (funder_id, company_name, round, announced_on)
);

-- How to reach a funder or person. Saudi Arabia (PDPL) and others need opt-in,
-- so pitch forms and published inboxes are preferred over personal email.
create table if not exists contact_routes (
  id               bigint generated always as identity primary key,
  funder_id        uuid references funders(id) on delete cascade,
  person_id        uuid references funder_people(id) on delete cascade,
  kind             text not null check (kind in ('pitch_form', 'application_portal', 'generic_email', 'work_email', 'published_profile', 'warm_intro_only', 'event')),
  value            text not null,
  consent_note     text,                            -- e.g. 'published for pitches', 'opt-in required'
  source_id        bigint references sources(id) on delete set null,
  verified_at      timestamptz,
  created_at       timestamptz not null default now(),
  check (funder_id is not null or person_id is not null),
  unique nulls not distinct (funder_id, person_id, kind, value)
);

-- One row per claim, with where it came from. The gardener re-checks these.
create table if not exists facts (
  id               bigint generated always as identity primary key,
  entity_type      text not null check (entity_type in ('funder', 'programme', 'person', 'deal')),
  entity_id        text not null,
  field            text not null,                   -- e.g. 'cheque_max', 'deadline', 'sectors'
  value            jsonb not null,
  source_id        bigint references sources(id) on delete set null,
  quote            text,                            -- the exact words on the page
  observed_at      timestamptz not null default now(),
  confidence       real not null default 0.5 check (confidence between 0 and 1),
  extracted_by     text not null default 'rule',    -- 'rule', 'api', or a model id
  superseded_at    timestamptz
);

-- The gardener's to-do list. Workers claim jobs with FOR UPDATE SKIP LOCKED.
create table if not exists work_queue (
  id               bigint generated always as identity primary key,
  kind             text not null,                   -- e.g. 'fetch_source', 'extract', 'verify_funder', 'deep_search'
  dedupe_key       text unique,                     -- stops the same job being queued twice
  payload          jsonb not null default '{}'::jsonb,
  priority         int not null default 100,        -- lower runs first
  run_after        timestamptz not null default now(),
  attempts         int not null default 0,
  max_attempts     int not null default 5,
  locked_at        timestamptz,
  locked_by        text,
  done_at          timestamptz,
  last_error       text,
  created_at       timestamptz not null default now()
);

-- Daily usage per provider, so free tiers and the AI budget are never exceeded.
create table if not exists provider_usage (
  provider         text not null,
  day              date not null default current_date,
  calls            int not null default 0,
  cost_usd         numeric not null default 0,
  primary key (provider, day)
);

-- Exchange rates for showing every amount in USD and GBP as well as its own currency.
create table if not exists fx_rates (
  currency         text primary key,                -- ISO 4217
  per_usd          numeric not null,                -- units of this currency per 1 USD
  as_of            date not null
);

-- People and organisations who asked not to be contacted or listed.
-- Emails and domains are stored as SHA-256 hashes of the lower-cased value.
create table if not exists suppression_list (
  id               bigint generated always as identity primary key,
  kind             text not null check (kind in ('email', 'domain', 'funder', 'person')),
  value_hash       text not null,
  reason           text not null default 'opt_out',
  created_at       timestamptz not null default now(),
  unique (kind, value_hash)
);

create index if not exists funders_category_idx on funders (category);
create index if not exists funders_check_idx on funders (next_check_due);
create index if not exists funders_geo_idx on funders using gin (invests_in);
create index if not exists funders_sectors_idx on funders using gin (sectors);
create index if not exists programmes_deadline_idx on programmes (status, deadline);
create index if not exists programmes_check_idx on programmes (next_check_due);
create index if not exists programmes_geo_idx on programmes using gin (invests_in);
create index if not exists deals_funder_idx on deals (funder_id, announced_on desc);
create index if not exists facts_entity_idx on facts (entity_type, entity_id, field);
create index if not exists sources_next_fetch_idx on sources (next_fetch_at);
create index if not exists work_queue_ready_idx on work_queue (priority, run_after) where done_at is null;

-- ---------------------------------------------------------------------------
-- Outreach from the founder's own email, and reply tracking.
-- Each email draft gets a hidden Bcc address (s-<token>@INBOUND_DOMAIN): when that
-- copy arrives, the item moves to Sent. Each workspace gets one address to forward
-- replies to (r-<token>@INBOUND_DOMAIN), and Claude sorts what arrives there.
-- ---------------------------------------------------------------------------
alter table outreach_items add column if not exists reply jsonb;
create table if not exists mail_tokens (
  token         text primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  item_id       text,
  kind          text not null check (kind in ('send', 'reply')),
  created_at    timestamptz not null default now(),
  unique nulls not distinct (workspace_id, item_id, kind)
);
-- One row per received email, so a webhook retried by Resend is handled once.
create table if not exists inbound_emails (
  email_id      text primary key,
  workspace_id  uuid references workspaces(id) on delete cascade,
  item_id       text,
  kind          text,
  outcome       text,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Live search for one founder (Funding matches). Search results are cached by query so
-- founders with the same profile share one paid search; each run is logged so
-- per-founder daily limits hold.
-- ---------------------------------------------------------------------------
create table if not exists search_cache (
  query         text primary key,
  provider      text,
  hits          jsonb not null default '[]',
  created_at    timestamptz not null default now()
);
create table if not exists live_searches (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  profile_key   text not null,
  queries       jsonb not null default '[]',
  pages_read    int not null default 0,
  offers_found  int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists live_searches_ws_idx on live_searches (workspace_id, created_at desc);
-- A founder's own deep search: the plan Claude wrote for them and how far it has got.
create table if not exists founder_scouts (
  workspace_id  uuid primary key references workspaces(id) on delete cascade,
  profile_key   text not null,
  niche         text,
  tags          text[] not null default '{}',
  plan          jsonb not null default '[]',
  next_index    int not null default 0,
  searches      int not null default 0,
  pages         int not null default 0,
  found         int not null default 0,
  planned_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- Funders and programmes found by a founder's own search, with why they fit that founder.
create table if not exists scout_hits (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  entity_type   text not null check (entity_type in ('funder', 'programme')),
  entity_id     text not null,
  reasons       text[] not null default '{}',
  urls          text[] not null default '{}',
  created_at    timestamptz not null default now(),
  primary key (workspace_id, entity_type, entity_id)
);
-- Claude Haiku's quick 0-10 screen of a funder for one founder, which picks what gets judged in depth.
create table if not exists fit_screens (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  target_id     text not null,
  profile_key   text not null,
  score         int not null,
  created_at    timestamptz not null default now(),
  primary key (workspace_id, target_id)
);
-- When a funder's own site was last looked for, to fill in thesis, stages, cheque and geography.
alter table funders add column if not exists enriched_at timestamptz;
-- Claude's judgement of how well one funder or programme fits one founder, so each pair is judged once.
create table if not exists fit_checks (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  target_id     text not null,
  profile_key   text not null,
  fit           int not null,
  money_type    text not null,
  eligible      text not null,
  notes         text[] not null default '{}',
  created_at    timestamptz not null default now(),
  primary key (workspace_id, target_id)
);
-- Programmes that need the founder to move there (e.g. a government accelerator abroad), and whether a visa comes with it.
alter table programmes add column if not exists relocate_to text[] not null default '{}';
alter table programmes add column if not exists visa_support boolean;
-- How often a programme runs again (e.g. 'twice a year'), so a closed round still shows as one to get ready for.
alter table programmes add column if not exists recurs text;
-- "Find more like this" (Pro): a founder asks for more opportunities like one they love, and a search runs just for that kind.
create table if not exists more_like_hunts (
  id              bigserial primary key,
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  seed_target_id  text,
  seed_name       text not null,
  seed_url        text,
  pattern         text,
  plan            jsonb not null default '[]',
  next_index      int not null default 0,
  searches        int not null default 0,
  pages           int not null default 0,
  found           int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists more_like_hunts_workspace on more_like_hunts (workspace_id, created_at desc);
-- Funding alerts (Pro): programmes a founder watches, emailed when a round opens and before the deadline.
create table if not exists funding_alerts (
  id              bigserial primary key,
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  programme_id    uuid not null references programmes(id) on delete cascade,
  seen_status     text not null default 'open',
  seen_deadline   date,
  reminded        int[] not null default '{}',
  checked_at      timestamptz,
  last_email_at   timestamptz,
  last_email      text,
  created_at      timestamptz not null default now(),
  unique (workspace_id, programme_id)
);
-- What a funder or programme says it stands for (vision, philosophy, way of working, beliefs, outcomes),
-- each with the exact quote and page. Shared by every founder. An empty statements object means its pages didn't say.
create table if not exists funder_values (
  target_id     text primary key,                 -- 'programme-<id>' or 'funder-<id>'
  statements    jsonb not null default '{}',      -- { vision: { says, quote, url }, ... }
  pages         text[] not null default '{}',
  read_at       timestamptz not null default now()
);
-- Which version of the reading instructions wrote a row, so better instructions read the pages again.
alter table funder_values add column if not exists version int not null default 1;
-- Claude's comparison of one founder's values with one funder's, so each pair is compared once.
create table if not exists value_checks (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  target_id     text not null,
  values_key    text not null,
  dims          jsonb not null,
  created_at    timestamptz not null default now(),
  primary key (workspace_id, target_id)
);
-- Results of the matching test set (lib/funding/match-eval.ts), kept so a change can be compared with the last run.
create table if not exists match_eval_runs (
  id          bigserial primary key,
  profile     text not null,
  commit_sha  text,
  result      jsonb,                              -- null while it's running
  created_at  timestamptz not null default now()
);

-- "Why you": what a founder has really done. Rows with no workspace_id are about the
-- founder and shared by all their businesses; the rest belong to one business. Uploaded
-- CVs and letters are never stored, only the lines the founder chose to keep.
create table if not exists founder_proof (
  id            uuid primary key default gen_random_uuid(),
  user_id       integer not null references users(id) on delete cascade,
  workspace_id  uuid references workspaces(id) on delete cascade,
  kind          text not null,
  body          text not null,
  who           text,
  link          text,
  source        text not null default 'you',
  source_name   text,
  created_at    timestamptz not null default clock_timestamp(),
  updated_at    timestamptz not null default clock_timestamp()
);
create index if not exists founder_proof_user_idx on founder_proof (user_id, workspace_id);

-- The written answer to "why should I back you?", one per business.
create table if not exists why_back_you (
  workspace_id  uuid primary key references workspaces(id) on delete cascade,
  user_id       integer not null references users(id) on delete cascade,
  data          jsonb not null,
  updated_at    timestamptz not null default now()
);

-- Documents read and answers written, for the 30-day limits. Counted per founder, not per business.
create table if not exists proof_runs (
  id            bigint generated always as identity primary key,
  user_id       integer not null references users(id) on delete cascade,
  kind          text not null,
  created_at    timestamptz not null default now()
);
create index if not exists proof_runs_user_idx on proof_runs (user_id, kind, created_at desc);

-- What founders looked for and the database had too little of, for the social media radar to search for.
-- Only the kind of business and the country: nothing here links to a founder.
create table if not exists funding_gaps (
  id             bigserial primary key,
  gap_key        text not null unique,
  business_kind  text not null,
  country        text not null default 'GLOBAL',
  asked          int not null default 1,
  created_at     timestamptz not null default now(),
  last_asked_at  timestamptz not null default now(),
  sent_at        timestamptz
);
-- The kind of business in a few plain words ("street food"), written without names or details.
alter table founder_scouts add column if not exists kind text;
-- The kinds of funding the founder asked for when the searches were planned, so a new answer gets new searches.
alter table founder_scouts add column if not exists prefs_key text not null default '';
-- The social media radar: funding posts Muse found on Facebook, Instagram and Threads, sent by email.
-- Each is only a lead until the funder's own page confirms it. No names of people who posted are kept.
create table if not exists social_leads (
  id              bigserial primary key,
  dedupe_key      text not null unique,
  name            text not null,
  funder          text,
  official_url    text,
  post_url        text,
  posted_on       date,
  cares_about     text,
  status          text not null default 'waiting' check (status in ('waiting', 'added', 'known', 'nothing')),
  reason          text,
  found           text[] not null default '{}',
  created_at      timestamptz not null default now(),
  checked_at      timestamptz
);
-- Settings the admin controls (e.g. 'spending': whether paid work may run) and small notes to self (when an alarm was last emailed).
create table if not exists app_settings (
  key         text primary key,
  value       text not null,
  updated_at  timestamptz not null default now()
);
-- What Claude costs: one row per day, kind of work and model, worked out from the tokens each call reports.
create table if not exists claude_usage (
  day            date not null default current_date,
  feature        text not null,
  model          text not null,
  calls          int not null default 0,
  input_tokens   bigint not null default 0,
  output_tokens  bigint not null default 0,
  cost_usd       numeric not null default 0,
  primary key (day, feature, model)
);
-- What Claude costs for each founder's account, a row a day, and how many funders it checked for them. Both count towards monthly limits.
create table if not exists founder_claude_usage (
  account_id      uuid not null references workspaces(id) on delete cascade,
  day             date not null default current_date,
  calls           int not null default 0,
  cost_usd        numeric not null default 0,
  funders_judged  int not null default 0,
  primary key (account_id, day)
);
-- Pages the admin took out. They are never read again, so what was on them doesn't come back.
create table if not exists blocked_pages (
  url         text primary key,
  created_at  timestamptz not null default now()
);
-- Which countries a founder has signed in from: the country only, worked out by our host, never an IP address or a town.
create table if not exists founder_countries_seen (
  user_id     integer not null references users(id) on delete cascade,
  country     text not null,
  first_seen  date not null default current_date,
  last_seen   date not null default current_date,
  primary key (user_id, country)
);
-- Which version of the privacy policy a founder has been told about, so each change is shown to them once.
create table if not exists policy_notices (
  user_id     integer primary key references users(id) on delete cascade,
  version     date not null,
  seen_at     timestamptz not null default now()
);
-- How a founder says they heard about us. Asked once; 'skipped' means they'd rather not say.
create table if not exists heard_from (
  user_id     integer primary key references users(id) on delete cascade,
  answer      text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- More than one business per account (Pro). A founder's first business is the row
-- with user_id: it is the account, and it owns the plan. Each other business is a
-- row with no user_id that points at the first one. Removing a business hides it.
-- ---------------------------------------------------------------------------
alter table workspaces add column if not exists parent_id uuid references workspaces(id) on delete cascade;
alter table workspaces add column if not exists archived_at timestamptz;
create index if not exists workspaces_parent_idx on workspaces (parent_id);

-- ---------------------------------------------------------------------------
-- Deep research on one funder (Pro). funder_dossiers holds sourced facts about a funder,
-- shared by every founder matched to it. funder_research holds one founder's run and their
-- own plan. research_starts counts runs towards the monthly number.
-- ---------------------------------------------------------------------------
create table if not exists funder_dossiers (
  key           text primary key,
  dossier       jsonb not null,
  created_at    timestamptz not null default now()
);
create table if not exists funder_research (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  key           text not null,
  name          text not null,
  subject       jsonb not null,
  status        text not null check (status in ('searching', 'reading', 'planning', 'ready', 'failed')),
  pages         jsonb,
  pages_read    int not null default 0,
  searches      int not null default 0,
  dossier       jsonb,
  plan          jsonb,
  reworks       int not null default 0,
  error         text,
  busy_until    timestamptz,
  started_at    timestamptz not null default now(),
  primary key (workspace_id, key)
);
create table if not exists research_starts (
  id            bigserial primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  key           text not null,
  created_at    timestamptz not null default now()
);
create index if not exists research_starts_workspace on research_starts (workspace_id, created_at desc);
`;
