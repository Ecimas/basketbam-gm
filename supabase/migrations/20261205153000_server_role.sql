-- The game server logs in as its own role (basketbam_server), not as postgres.
-- The role and its password are created by hand (never in git):
--   create role basketbam_server login password '...' noinherit;
-- Then this migration gives it exactly the game tables.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'basketbam_server') then
    grant usage on schema public to basketbam_server;
    grant select, insert, update, delete on public.worlds, public.world_snapshots, public.world_actions, public.managers to basketbam_server;
    grant usage, select on all sequences in schema public to basketbam_server;
    if not exists (select 1 from pg_policies where policyname = 'server_all' and tablename = 'worlds') then
      create policy server_all on public.worlds for all to basketbam_server using (true) with check (true);
      create policy server_all on public.world_snapshots for all to basketbam_server using (true) with check (true);
      create policy server_all on public.world_actions for all to basketbam_server using (true) with check (true);
      create policy server_all on public.managers for all to basketbam_server using (true) with check (true);
    end if;
  end if;
end $$;
