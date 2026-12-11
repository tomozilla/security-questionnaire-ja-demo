-- Security questionnaire notebook: one row per question, with the answer, an evidence link,
-- the date it was last checked, and dated snapshots of a small posture check.
-- Run once in the SQL editor (it is safe to re-run).

-- 1) Helper functions live in a schema the Data API does not expose.
create schema if not exists qa_private;
grant usage on schema qa_private to authenticated;

-- Team members and their role. RLS on, no policies: the page cannot read or change it directly.
create table if not exists qa_private.team (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  role text not null check (role in ('editor', 'viewer'))
);
alter table qa_private.team enable row level security;

create or replace function qa_private.is_member()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from qa_private.team where user_id = (select auth.uid())); $$;

create or replace function qa_private.is_editor()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from qa_private.team where user_id = (select auth.uid()) and role = 'editor'); $$;

revoke all on function qa_private.is_member(), qa_private.is_editor() from public, anon;
grant execute on function qa_private.is_member(), qa_private.is_editor() to authenticated;

-- 2) The questions and answers.
create table if not exists public.qa_items (
  id bigint generated always as identity primary key,
  category text not null,
  question text not null,
  answer text not null default '',
  evidence_url text,
  checked_on date,
  status text not null default 'draft' check (status in ('draft', 'ready')),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.qa_items enable row level security;

drop policy if exists "qa_items: members read" on public.qa_items;
create policy "qa_items: members read" on public.qa_items
  for select to authenticated using ((select qa_private.is_member()));

drop policy if exists "qa_items: editors update" on public.qa_items;
create policy "qa_items: editors update" on public.qa_items
  for update to authenticated
  using ((select qa_private.is_editor()))
  with check ((select qa_private.is_editor()));

drop policy if exists "qa_items: editors insert" on public.qa_items;
create policy "qa_items: editors insert" on public.qa_items
  for insert to authenticated with check ((select qa_private.is_editor()));
-- No delete policy on purpose: nobody can delete a question from the page.

-- Who changed a row and when: set on the server, not by the page.
create or replace function qa_private.touch()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_by := (select auth.uid());
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists qa_items_touch on public.qa_items;
create trigger qa_items_touch before insert or update on public.qa_items
  for each row execute function qa_private.touch();

-- 3) Dated snapshots of the posture check.
create table if not exists public.qa_checks (
  id bigint generated always as identity primary key,
  run_at timestamptz not null default now(),
  run_by uuid references auth.users (id) on delete set null,
  findings jsonb not null
);
alter table public.qa_checks enable row level security;

drop policy if exists "qa_checks: members read" on public.qa_checks;
create policy "qa_checks: members read" on public.qa_checks
  for select to authenticated using ((select qa_private.is_member()));
-- No insert/update/delete policy: rows are only written by qa_run_check() below.

-- 4) The check itself. It reads the system catalog, so it runs as its owner (security definer),
--    and it refuses anyone who is not an editor.
create or replace function public.qa_run_check()
returns public.qa_checks
language plpgsql security definer set search_path = ''
as $$
declare
  result jsonb;
  saved public.qa_checks;
begin
  if not qa_private.is_editor() then
    raise exception 'only editors can run the check' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(f order by f->>'level', f->>'item'), '[]'::jsonb) into result
  from (
    -- a) tables in the API schema without RLS: anyone with the public key can read them
    select jsonb_build_object('level', '1-error', 'kind', 'rls_disabled',
                              'item', format('%I.%I', n.nspname, c.relname)) as f
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
    union all
    -- b) RLS on but no policy: nobody can use the table through the API (often fine, sometimes a mistake)
    select jsonb_build_object('level', '3-info', 'kind', 'rls_no_policy',
                              'item', format('%I.%I', n.nspname, c.relname))
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
      and not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid)
    union all
    -- c) SECURITY DEFINER functions in the API schema that anon or signed-in users can call
    select jsonb_build_object('level',
                              case when pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
                                   then '1-error' else '2-warning' end,
                              'kind', case when pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
                                           then 'definer_callable_by_anon' else 'definer_callable_by_signed_in' end,
                              'item', format('%I.%I()', n.nspname, p.proname))
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and (pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
           or pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  ) s(f);

  insert into public.qa_checks (run_by, findings)
  values ((select auth.uid()), result)
  returning * into saved;
  return saved;
end;
$$;

revoke all on function public.qa_run_check() from public, anon;
grant execute on function public.qa_run_check() to authenticated;

-- 5) Names for the "last edited by" column, only for team members.
create or replace function public.qa_team_names()
returns table (user_id uuid, display_name text, role text)
language sql stable security definer set search_path = ''
as $$
  select t.user_id, t.display_name, t.role from qa_private.team t where qa_private.is_member();
$$;
revoke all on function public.qa_team_names() from public, anon;
grant execute on function public.qa_team_names() to authenticated;
