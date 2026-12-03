-- FundPatnr schema. Run in the Supabase SQL editor (or `supabase db push`).
-- All access goes through Next.js API routes using the service role key,
-- so Row Level Security is enabled with no public policies (deny by default).

create table if not exists public.workspaces (
  id          uuid primary key,
  plan        text not null default 'free' check (plan in ('free', 'pro')),
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.scout_runs (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  source        text not null check (source in ('live', 'demo')),
  result_count  int not null default 0,
  created_at    timestamptz not null default now()
);

create table if not exists public.outreach_events (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  item_id       text not null,
  status        text not null,
  source        text not null,
  error         text,
  created_at    timestamptz not null default now()
);

create index if not exists scout_runs_workspace_idx on public.scout_runs (workspace_id, created_at desc);
create index if not exists outreach_events_workspace_idx on public.outreach_events (workspace_id, created_at desc);

alter table public.workspaces enable row level security;
alter table public.scout_runs enable row level security;
alter table public.outreach_events enable row level security;

-- Mark a workspace as Pro after payment (run manually, or from a Stripe webhook):
-- update public.workspaces set plan = 'pro' where id = '<client_reference_id>';
