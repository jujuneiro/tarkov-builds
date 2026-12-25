-- Предложение для проверки владельцем после inspect-access.sql.
-- Только для схемы из docs/DATABASE.md. Требуются существующие quests, user_roles и quest_progress.
-- Не включать в автоматические миграции. До согласования оставлять ROLLBACK.
begin;
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  selected_mode text not null check (selected_mode in ('pvp','pve')),
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
-- Проверяем контракт профиля и ключ для upsert до изменения прав.
select user_id, selected_mode, settings, updated_at from public.user_settings limit 0;
do $$ begin
  if not exists (
    select 1 from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum=i.indkey[0]
    where i.indrelid='public.user_settings'::regclass and i.indisunique and i.indisvalid
      and i.indnkeyatts=1 and i.indpred is null and a.attname='user_id' and a.atttypid='uuid'::regtype
  ) then raise exception 'Check user_settings.user_id and its unique index'; end if;
end $$;

alter table public.user_settings enable row level security;
alter table public.user_roles enable row level security;
alter table public.quest_progress enable row level security;
alter table public.quests enable row level security;
revoke all on public.user_roles, public.user_settings, public.quest_progress, public.quests
  from public, anon, authenticated;
grant select on public.user_roles to authenticated;
grant select, insert, update on public.user_settings to authenticated;
grant select, insert, update, delete on public.quest_progress to authenticated;
grant select on public.quests to anon, authenticated;
grant insert, update on public.quests to authenticated;

-- Ограничительные правила срабатывают даже при наличии более широких разрешающих правил.
drop policy if exists tl_profile_limit on public.user_settings;
create policy tl_profile_limit on public.user_settings as restrictive for all to anon, authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists tl_profile_owner on public.user_settings;
create policy tl_profile_owner on public.user_settings for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists tl_progress_limit on public.quest_progress;
create policy tl_progress_limit on public.quest_progress as restrictive for all to anon, authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists tl_progress_owner on public.quest_progress;
create policy tl_progress_owner on public.quest_progress for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists tl_roles_limit on public.user_roles;
create policy tl_roles_limit on public.user_roles as restrictive for select to anon, authenticated
  using (user_id=(select auth.uid()));
drop policy if exists tl_roles_self on public.user_roles;
create policy tl_roles_self on public.user_roles for select to authenticated
  using (user_id=(select auth.uid()));

-- Запрос идёт от текущей роли. Читается только её собственная запись.
create or replace function public.is_tactical_lab_admin()
returns boolean language sql stable security invoker set search_path = ''
as $$ select exists(select 1 from public.user_roles
  where user_id=(select auth.uid()) and role='admin') $$;
revoke all on function public.is_tactical_lab_admin() from public, anon;
grant execute on function public.is_tactical_lab_admin() to authenticated;
drop policy if exists tl_quests_insert on public.quests;
create policy tl_quests_insert on public.quests as restrictive for insert to authenticated
  with check ((select public.is_tactical_lab_admin()));
drop policy if exists tl_quests_update on public.quests;
create policy tl_quests_update on public.quests as restrictive for update to authenticated
  using ((select public.is_tactical_lab_admin())) with check ((select public.is_tactical_lab_admin()));
-- Существующие разрешающие правила INSERT/UPDATE/SELECT таблицы quests должны быть проверены заранее.
rollback;
