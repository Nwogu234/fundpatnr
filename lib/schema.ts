import "server-only";

/** Same SQL as db/schema.sql (kept in sync by `npm run db:check`). Applied automatically by ensureSchema(). */
export const SCHEMA_SQL = `-- FundPatnr schema for plain Postgres (Neon or any Postgres 13+).
-- The app applies this automatically on first use (see lib/schema.ts, which
-- holds the same SQL). Every statement is idempotent, so it is safe to re-run.
-- Access control lives in the API routes: each route checks the Auth.js session
-- and only touches the workspace whose user_id matches the signed-in user.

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

-- One workspace per signed-in founder.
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
`;
