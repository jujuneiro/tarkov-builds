# Tactical Lab

Веб-приложение с инструментами для игроков Escape from Tarkov.

Сайт: https://jujuneiro.github.io/tarkov-builds/

## Возможности
- Конфигуратор оружия и модификаций.
- Расчёт характеристик оружейных сборок.
- Квесты PvP и PvE.
- Подсказки и руководства по заданиям.
- Сохранение прогресса пользователей.
- Регистрация и авторизация через Supabase.
- Административное редактирование и импорт заданий.
- Автономный компонент интерактивной карты Reserve (пока не подключён к навигации).

## Технологии
- React 19
- Vite 8
- JavaScript
- Supabase
- GitHub Pages

## Локальный запуск

Установи Node.js, затем выполни в PowerShell:

    npm.cmd install
    npm.cmd run dev

## Проверка

    npm.cmd run build
    npm.cmd run lint

## Переменные окружения

Используются VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY.
Значения хранятся локально в .env.local.
Не публикуй секретные ключи и не добавляй .env.local в Git.

## Публикация

Сайт размещён на GitHub Pages.
Базовый путь Vite: /tarkov-builds/.
Публикация выполняется через GitHub Actions.

## Документация
- docs/PROJECT_OVERVIEW.md — обзор проекта.
- docs/CURRENT_STATE.md — текущее состояние.
- docs/ARCHITECTURE.md — архитектура.
- docs/DATABASE.md — база данных.
- docs/DECISIONS.md — технические решения.
- docs/ROADMAP.md — план развития.
- docs/CHANGELOG.md — история изменений.
- docs/AI_HANDOFF.md — передача контекста между ИИ.
- AI_RULES.md — обязательные правила для ИИ.

## Правила для ИИ

Перед работой читать AI_RULES.md и документацию в docs/.
После каждого изменения кода обновлять документацию в рамках той же задачи.
