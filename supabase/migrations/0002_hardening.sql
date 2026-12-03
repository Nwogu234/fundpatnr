-- FundPatnr hardening: workspace ownership via Supabase Auth, and outreach
-- items in their own table so status updates are single-row and atomic.
-- All access still goes through Next.js API routes (service role) after the
-- route has verified the caller with supabase.auth.getUser(). RLS stays on
-- with no public policies (deny by default for the anon/authenticated roles).

-- 1. Ownership: one workspace per signed-in user.
alter table public.workspaces
  add column if not exists user_id uuid references auth.users(id) on delete cascade;

create unique index if not exists workspaces_user_id_key on public.workspaces (user_id);

-- 2. Outreach items, one row each.
create table if not exists public.outreach_items (
  id            text primary key,
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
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

create index if not exists outreach_items_workspace_idx on public.outreach_items (workspace_id, created_at);

alter table public.outreach_items enable row level security;

-- 3. Move any outreach still stored inside workspaces.data into the new table.
insert into public.outreach_items (
  id, workspace_id, target_id, target_name, target_org, kind, channel, contact,
  subject, body, mode, approved, status, last_error, created_at, updated_at
)
select
  o->>'id', w.id, o->>'targetId', o->>'targetName', o->>'targetOrg', o->>'kind', o->>'channel', o->>'contact',
  o->>'subject', o->>'body', coalesce(o->>'mode', 'review'), coalesce((o->>'approved')::boolean, false),
  coalesce(o->>'status', 'Draft'), o->>'lastError',
  coalesce((o->>'createdAt')::timestamptz, now()), coalesce((o->>'updatedAt')::timestamptz, now())
from public.workspaces w
cross join lateral jsonb_array_elements(coalesce(w.data->'outreach', '[]'::jsonb)) as o
where o ? 'id'
on conflict (id) do nothing;

update public.workspaces set data = data - 'outreach' where data ? 'outreach';

-- 4. Fast lookups for the /api/scout rate limit (live runs per workspace per hour).
create index if not exists scout_runs_rate_idx on public.scout_runs (workspace_id, source, created_at desc);

-- Workspaces created before this migration have no owner (user_id is null) and
-- can't be reached through the API any more. Claim one for a user manually if needed:
-- update public.workspaces set user_id = '<auth.users.id>' where id = '<workspace id>';
