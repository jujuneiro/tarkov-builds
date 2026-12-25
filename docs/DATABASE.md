# База данных Tactical Lab

Состояние проверено по исходникам, SQL-файлу `SUPABASE-QUEST-EDITOR.sql` и метаданным удалённого Supabase 04.12.2026.

## 1. Подключение

Файл: `src/supabase.js`.

Переменные:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Клиент создаётся только при наличии обеих переменных.

## 2. Таблица quests

Подтверждённая структура:
- `mode` — text, NOT NULL, значения pvp/pve.
- `id` — text, NOT NULL.
- `quest_data` — jsonb, NOT NULL.
- `guide_data` — jsonb, NOT NULL, DEFAULT '{}'.
- `is_deleted` — boolean, NOT NULL, DEFAULT false.
- `created_by` — uuid, ссылка на auth.users(id), ON DELETE SET NULL.
- `created_at` — timestamptz, DEFAULT now().
- `updated_at` — timestamptz, DEFAULT now().

Первичный ключ: `(mode, id)`.
Индекс: `quests_mode_idx` по `mode`.

RLS включён.

Политики:
- `Anyone can read quests` — публичное чтение.
- `Admins can insert quests` — запись только администраторами.
- `Admins can update quests` — изменение только администраторами.
- `Admins can delete quests` — удаление только администраторами.

Приложение использует upsert с конфликтом `mode,id`.
Удаление заданий выполняется мягко через `is_deleted = true`.

Таблица включена в `supabase_realtime`.

## 3. Таблица quest_progress

Подтверждённая структура:
- `user_id` — uuid, NOT NULL, FK auth.users(id), ON DELETE CASCADE.
- `mode` — text, NOT NULL, CHECK pvp/pve.
- `quest_id` — text, NOT NULL.
- `completed` — boolean, NOT NULL, DEFAULT false.
- `updated_at` — timestamptz, NOT NULL, DEFAULT now().
- `checks` — jsonb, NOT NULL, DEFAULT '{}'.

Первичный ключ: `(user_id, mode, quest_id)`.

RLS включён.

Политика:
- `Users manage own progress` — ALL для authenticated, USING и WITH CHECK проверяют `auth.uid() = user_id`.

Приложение читает, записывает и удаляет прогресс только для текущего пользователя.

Upsert использует конфликт `user_id,mode,quest_id`.

Гостевой прогресс хранится в localStorage:
`tactical-lab-quests-guest-${mode}`.

## 4. Таблица user_roles

Подтверждённая структура:
- `user_id` — uuid, NOT NULL, FK auth.users(id), ON DELETE CASCADE.
- `role` — text, NOT NULL, CHECK разрешает только `admin`.

Первичный ключ: `(user_id, role)`.

RLS включён.

Политика:
- `Users can view own role` — SELECT для authenticated, USING `auth.uid() = user_id`.

Приложение проверяет наличие строки с `role = 'admin'` для текущего пользователя.

## 5. Функция is_tactical_lab_admin()

Функция существует в схеме public.

- Возвращает boolean.
- Язык SQL.
- STABLE.
- SECURITY DEFINER.
- search_path = public.
- Проверяет наличие роли admin в user_roles для auth.uid().

Фактические права EXECUTE после аудита:
- anon — нет.
- authenticated — есть.
- service_role — есть.
- postgres — владелец функции.

У PUBLIC отозван EXECUTE. Для authenticated и service_role право выдано явно. Проверка эффективных прав подтвердила результат.

## 6. Дополнительные таблицы

В public обнаружены:
- `user_settings` — используется приложением для хранения настроек и данных профиля игрока. Профиль разделяет данные PvP и PvE. Экономический модуль использует сохранённый контекст игрока.
- `profiles` — таблица обнаружена, назначение и актуальность использования требуют отдельной проверки.
- `quest_favorites` — таблица обнаружена, прямое использование в текущем коде не подтверждено.
- `quest_notes` — таблица обнаружена, прямое использование в текущем коде не подтверждено.

Проверка каталогов 25.12.2026 подтвердила поля user_id (uuid, PK), selected_mode (text), settings (jsonb), updated_at (timestamptz). RLS ограничивает чтение и запись владельцем строки по auth.uid(). Профили режимов хранятся в settings.playerProfiles. При первом сохранении переносится старый профиль из playerProfile, включая случай переключения режима до сохранения.

## 7. Права и безопасность

После аудита широкие табличные GRANT для PUBLIC, anon и authenticated отозваны, затем выданы только необходимые права.

Фактические права:

| Таблица | Роль | SELECT | INSERT | UPDATE | DELETE | TRUNCATE |
|---|---|---:|---:|---:|---:|---:|
| quests | anon | да | нет | нет | нет | нет |
| quests | authenticated | да | да | да | нет | нет |
| quest_progress | anon | нет | нет | нет | нет | нет |
| quest_progress | authenticated | да | да | да | да | нет |
| user_roles | anon | нет | нет | нет | нет | нет |
| user_roles | authenticated | да | нет | нет | нет | нет |
| profiles | anon / authenticated | нет | нет | нет | нет | нет |
| quest_favorites | anon / authenticated | нет | нет | нет | нет | нет |
| quest_notes | anon / authenticated | нет | нет | нет | нет | нет |
| user_settings | anon | нет | нет | нет | нет | нет |
| user_settings | authenticated | да | да | да | да | нет |

RLS и существующие политики сохранены без изменений. Они продолжают ограничивать доступ к строкам: общие задания изменяют только администраторы, прогресс доступен пользователю в пределах его собственных записей.

Права service_role и postgres в ходе отзыва табличных привилегий не затрагивались. Явных отдельных прав на уровне столбцов не обнаружено.

## 8. Realtime

`public.quests` присутствует в публикации `supabase_realtime`.

## 9. Неизвестные и неподтверждённые сведения

- Назначение дополнительных таблиц.
- Нужны ли дополнительные индексы.
- Полный набор политик и прав для дополнительных таблиц.
- Причина первоначального расхождения фактических прав с SQL-файлом не установлена.
- Соответствие удалённой базы всем будущим изменениям SQL.

## 10. Правило обновления документации

При изменении SQL, Supabase-запросов или структуры таблиц:
- проверять соответствующий код;
- обновлять этот документ;
- фиксировать изменение в `docs/CHANGELOG.md`;
- обновлять `docs/AI_HANDOFF.md`, если изменилось текущее состояние проекта.

## Сверка 2026-12-25

Проверены метаданные пяти таблиц без чтения строк игроков. У profiles нет прав клиентских ролей, хотя политики чтения и изменения по id есть. У user_settings подтверждены права владельца, включая DELETE. В старой документации ошибочно указывалось отсутствие доступа. У quests подтверждены публичное чтение и ограничение вставки и изменения через is_tactical_lab_admin(). Физическое удаление роли authenticated не выдано. user_roles доступна только для чтения своей роли. У функции SECURITY DEFINER задан search_path=public, она сверяет auth.uid() и роль admin. EXECUTE недоступен anon. Для quest_progress подтверждена изоляция по user_id.

`sql/inspect-access.sql` описывает проверку метаданных. `sql/proposed-access.sql` — необязательное предложение для ревью с откатом по умолчанию. Сужает права профиля, использует SECURITY INVOKER и ограничительные политики. Для работы текущего профиля его применение не требуется. Старый SUPABASE-QUEST-EDITOR.sql выдаёт лишний DELETE, повторно не применять без проверки. Рабочая БД не изменялась.

Справка по [RLS Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security) и [ограничительным политикам PostgreSQL](https://www.postgresql.org/docs/current/sql-createpolicy.html).
