-- Tactical Lab: общая база квестов PvP/PvE и безопасное редактирование администратором.
-- Выполнить один раз в Supabase Dashboard -> SQL Editor -> New query.

create table if not exists public.quests (
  mode text not null check (mode in ('pvp', 'pve')),
  id text not null,
  quest_data jsonb not null,
  guide_data jsonb not null default '{}'::jsonb,
  is_deleted boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (mode, id)
);

create index if not exists quests_mode_idx on public.quests (mode);

alter table public.quests enable row level security;

-- Функция проверяет роль через защищённую таблицу user_roles.
-- SECURITY DEFINER нужен, чтобы проверка не зависела от политик чтения user_roles.
create or replace function public.is_tactical_lab_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = 'admin'
  );
$$;

revoke all on function public.is_tactical_lab_admin() from public;
grant execute on function public.is_tactical_lab_admin() to authenticated;

grant select on public.quests to anon, authenticated;
grant insert, update, delete on public.quests to authenticated;

drop policy if exists "Anyone can read quests" on public.quests;
create policy "Anyone can read quests"
  on public.quests for select
  using (true);

drop policy if exists "Admins can insert quests" on public.quests;
create policy "Admins can insert quests"
  on public.quests for insert to authenticated
  with check (public.is_tactical_lab_admin());

drop policy if exists "Admins can update quests" on public.quests;
create policy "Admins can update quests"
  on public.quests for update to authenticated
  using (public.is_tactical_lab_admin())
  with check (public.is_tactical_lab_admin());

drop policy if exists "Admins can delete quests" on public.quests;
create policy "Admins can delete quests"
  on public.quests for delete to authenticated
  using (public.is_tactical_lab_admin());

-- Включаем realtime для мгновенного обновления открытых страниц.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'quests'
     ) then
    execute 'alter publication supabase_realtime add table public.quests';
  end if;
end;
$$;
