-- Только метаданные. Не выводит строки пользователей и токены.
begin read only;
select c.relname, c.relrowsecurity, c.relforcerowsecurity, r.role,
  has_table_privilege(r.role, c.oid, 'SELECT') as can_read,
  has_table_privilege(r.role, c.oid, 'INSERT') as can_insert,
  has_table_privilege(r.role, c.oid, 'UPDATE') as can_update,
  has_table_privilege(r.role, c.oid, 'DELETE') as can_delete,
  has_table_privilege(r.role, c.oid, 'TRUNCATE') as can_truncate
from pg_class c cross join (values ('anon'),('authenticated')) r(role)
where c.relnamespace='public'::regnamespace
  and c.relname in ('user_settings','quest_progress','quests','user_roles');
select column_name, data_type, is_nullable from information_schema.columns
where table_schema='public' and table_name='user_settings';
select indexdef from pg_indexes where schemaname='public' and tablename='user_settings';
select tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies
where schemaname='public' and tablename in ('user_settings','quest_progress','quests','user_roles');
select p.prosecdef, p.proconfig, pg_get_functiondef(p.oid),
  has_function_privilege('anon', p.oid, 'execute') as guest_exec,
  has_function_privilege('authenticated', p.oid, 'execute') as user_exec
from pg_proc p where p.oid=to_regprocedure('public.is_tactical_lab_admin()');
rollback;
