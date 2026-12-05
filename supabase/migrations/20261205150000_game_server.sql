-- Basketbam GM: server-side game state.
--
-- The game server (packages/server) is the only thing that reads or writes
-- these tables. It connects with the database connection string, which
-- bypasses row level security. RLS is on with no policies, so the public
-- (anon / authenticated) API keys can't read or change any of it.

create table if not exists public.worlds (
  id text primary key,
  seed bigint not null,
  created_at timestamptz not null default now(),
  -- When the last game day was played (used to catch up after downtime).
  last_day_at timestamptz
);

-- Full world saves (gzipped JSON). Written after every game day and every few minutes.
create table if not exists public.world_snapshots (
  id bigserial primary key,
  world_id text not null references public.worlds(id) on delete cascade,
  created_at timestamptz not null default now(),
  day integer not null,
  season integer not null,
  -- Every action with a higher id must be replayed on top of this snapshot.
  last_action_id bigint not null default 0,
  data bytea not null
);
create index if not exists world_snapshots_world_idx on public.world_snapshots (world_id, id desc);

-- Journal of everything that changes a world, in order. Replayed after the latest snapshot on start.
create table if not exists public.world_actions (
  id bigserial primary key,
  world_id text not null references public.worlds(id) on delete cascade,
  at timestamptz not null default now(),
  user_id text,
  method text not null,
  args jsonb not null default '[]'::jsonb
);
create index if not exists world_actions_world_idx on public.world_actions (world_id, id);

-- Who manages which club (a readable copy of what is inside the world save).
create table if not exists public.managers (
  user_id text primary key,
  world_id text not null references public.worlds(id) on delete cascade,
  team_id text not null,
  club_name text not null,
  joined_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  unique (world_id, team_id)
);

alter table public.worlds enable row level security;
alter table public.world_snapshots enable row level security;
alter table public.world_actions enable row level security;
alter table public.managers enable row level security;
