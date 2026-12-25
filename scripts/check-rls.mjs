// Одноразовый PostgreSQL в памяти. URL, ключи и клиент Supabase здесь не используются.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { PGlite } from '../.tactical-tools.local/node_modules/@electric-sql/pglite/dist/index.js';

const sql = file => readFile(new URL('../' + file, import.meta.url), 'utf8');
const db = new PGlite();
const first = '00000000-0000-4000-8000-000000000001';
const second = '00000000-0000-4000-8000-000000000002';
const run = statement => db.exec(statement);
const rows = async statement => (await db.query(statement)).rows;
async function denied(statement) {
  await run('savepoint permission_test');
  await assert.rejects(() => db.query(statement), { code: '42501' });
  await run('rollback to permission_test');
}

try {
  await run(`create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${first}'), ('${second}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    create table public.user_roles(user_id uuid, role text, primary key(user_id,role));
    insert into public.user_roles values ('${second}','admin');
    create table public.quest_progress(user_id uuid, mode text, quest_id text, primary key(user_id,mode,quest_id));`);
  await run(await sql('SUPABASE-QUEST-EDITOR.sql'));
  const proposal = await sql('sql/proposed-access.sql');
  assert.match(proposal, /rollback;\s*$/i);
  await run(proposal.replace(/rollback;\s*$/i, ''));
  await run("set role anon");
  assert.deepEqual(await rows('select id from public.quests'), []);
  await denied('select settings from public.user_settings');
  await denied('select public.is_tactical_lab_admin()');
  await run(`set role authenticated; set test.uid='${first}'`);
  await run(`insert into public.user_settings(user_id, selected_mode) values ('${first}','pve');
    insert into public.quest_progress values ('${first}','pve','test');`);
  assert.equal((await rows("update public.user_settings set selected_mode='pvp' returning user_id")).length, 1);
  assert.equal((await rows('select * from public.user_roles')).length, 0);
  await denied(`insert into public.user_roles values ('${first}','admin')`);
  await denied(`insert into public.user_settings(user_id, selected_mode) values ('${second}','pve')`);
  await denied(`update public.user_settings set user_id='${second}'`);
  await denied("insert into public.quests(mode,id,quest_data) values ('pvp','test','{}')");
  await run(`set test.uid='${second}'`);
  assert.deepEqual(await rows('select * from public.user_settings'), []);
  assert.deepEqual(await rows("update public.user_settings set selected_mode='pve' returning user_id"), []);
  assert.deepEqual(await rows('select * from public.quest_progress'), []);
  await run("insert into public.quests(mode,id,quest_data) values ('pvp','test','{}')");
  assert.equal((await rows('update public.quests set is_deleted=true returning id')).length, 1);
  await denied('delete from public.quests');
  await run(`set test.uid='${first}'`);
  assert.deepEqual(await rows('update public.quests set is_deleted=false returning id'), []);
  await run('rollback');
  await run(await sql('sql/inspect-access.sql'));
  console.log('OK — локальная проверка профиля, прогресса, гостя, игрока и администратора. Откат выполнен.');
} finally {
  await db.close();
}
