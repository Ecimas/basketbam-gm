-- Name + password accounts run by the game server (no email needed).
create table if not exists public.accounts (
  user_id text primary key,
  name_key text not null unique,
  name text not null,
  pass_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.accounts enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'basketbam_server') then
    grant select, insert, update, delete on public.accounts to basketbam_server;
    if not exists (select 1 from pg_policies where policyname = 'server_all' and tablename = 'accounts') then
      create policy server_all on public.accounts for all to basketbam_server using (true) with check (true);
    end if;
  end if;
end $$;
