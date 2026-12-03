# Tactical Lab — визуальный редактор и импорт

## Визуальный редактор

Войдите под администраторским аккаунтом. На странице «Задания» выберите PvP или PvE, затем нажмите «Добавить квест» или откройте существующий квест и выберите редактирование. Все поля заполняются обычными формами; писать JSON/JavaScript не требуется.

В редакторе доступны основная информация, условия, цели с типом и локациями, предметные награды, репутация торговцев, подсказки, требования, ключи, прохождение и места поиска.

## Импорт JSON

Поддерживается JSON в формате исходных файлов Tactical Lab: массив `tasks` или сам массив квестов. Дополнительно можно приложить объект `guides.quests`, где ключ — ID квеста, значение — данные руководства. Пример: `templates/quest-import-template.json`.

## Импорт CSV

Первая строка — заголовки. Минимально нужны `name`, `trader`, `map`, `description`. Поля `id`, `level`, `experience`, `wikiLink`, `kappa`, `lightkeeper`, `type`, `optional`, `maps`, `requirements` необязательны. Каждая строка — одна цель; строки с одинаковым `id` (или названием, если ID не задан) объединяются в один квест. Несколько локаций и требований можно разделять `;` или `|`. Пример: `templates/quest-import-template.csv`.

Импорт добавляет/обновляет задания только в выбранном режиме PvP/PvE и не удаляет другие записи. Если ID уже существует в выбранном режиме, он будет обновлён.

## GitHub Pages + Supabase

В репозитории GitHub открой Settings → Secrets and variables → Actions → Variables и создай:

- `VITE_SUPABASE_URL` — URL проекта Supabase без `/rest/v1/`.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — публичный Publishable key Supabase.

Workflow `.github/workflows/deploy.yml` использует эти variables при `npm run build`. После push в ветку `main` GitHub Actions соберёт и опубликует сайт.

В Supabase → Authentication → URL Configuration добавь адрес GitHub Pages в Site URL и Redirect URLs, например `https://USERNAME.github.io/tarkov-builds/`. Используй фактический адрес репозитория.

Не добавляй `service_role` или `sb_secret` ключи во frontend или GitHub Pages.
