-- Open mode: single household, no sign-in. Anyone with the app link (and the
-- public anon key baked into it) can read and write Cora's data.
-- To go back to per-household access, drop the *_open policies.

do $$
declare t text;
begin
  foreach t in array array['households','babies','weights','settings','events','milk_batches','milk_consumption'] loop
    execute format('create policy %I on public.%I for all to anon, authenticated using (true) with check (true)', t || '_open', t);
  end loop;
end $$;

-- Seed the one household (idempotent).
insert into public.households (id, name)
  values ('00000000-0000-4000-8000-000000000001', 'Home') on conflict do nothing;
insert into public.babies (id, household_id, name, birth_date)
  values ('00000000-0000-4000-8000-0000000000c0', '00000000-0000-4000-8000-000000000001', 'Cora', '2026-12-06') on conflict do nothing;
insert into public.settings (baby_id)
  values ('00000000-0000-4000-8000-0000000000c0') on conflict do nothing;
