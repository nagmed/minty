# HANDOFF — текущее состояние Minty

Обновляется в конце каждого этапа. Последнее обновление: 2026-12-08, этап 1.

## Статус: этап 1 завершён

Сделано (этап 1 — каркас монорепо):

- npm workspaces: `server` (Fastify + TS), `bot` (заглушка до этапа 2), `web` (React + Vite + Tailwind v4), `shared` (типы User, Currency — экспортируется как TS-исходник)
- server: `/health` (200), Prisma 6 + SQLite, модель `User` (telegramId BigInt unique, currency RUB, timezone Europe/Moscow), миграция `init` применена, `server/.env.example`
- server: реестр модулей `server/src/modules/registry.ts` + модули-заглушки `subscriptions`, `goals`, `stats` (манифест + `GET /api/<id>` → `{ items: [] }`)
- web: web-shell — нижние табы собираются из манифестов модулей через `import.meta.glob` (`web/src/core/registry.ts`), таб «Главная» — часть ядра; FAB «+»; экраны-заглушки
- web: тема Telegram — токены в `web/src/index.css` (`--tg-theme-*` с фолбэками из DESIGN.md, тёмная через `prefers-color-scheme`), утилиты Tailwind `bg-bg/bg-card/text-hint/text-accent/...`; `@telegram-apps/sdk` инициализируется в `web/src/core/telegram.ts` (безопасно вне Telegram)
- Проверено: `npm run dev` поднимает оба сервера, `/health` → 200, табы переключаются (проверено в браузере), `npm run typecheck` чистый

Ранее (этап 0): репозиторий на GitHub (приватный, `main`), документация, дизайн-макет `design/mockup.html`.

## Следующий этап: 2 — Бот и авторизация

Что делать: раздел «Этап 2» в `docs/PLAN.md`. Понадобится токен бота от @BotFather (см. «Открытые вопросы»).

Зачем нужен каркас для этапа 2:

- Бот: писать в `bot/src/index.ts`, добавить зависимость grammY в `@minty/bot`; токен — в `server/.env` (`BOT_TOKEN` уже предусмотрен в `.env.example`)
- Авторизация: валидация initData на server, middleware в `server/src/` (ядро), авто-создание User через `prisma` из `server/src/db.ts`
- Vite проксирует `/api` и `/health` на `localhost:3000` — CORS в dev не нужен

## Ключевые решения (не пересматривать без запроса пользователя)

- **Scope (2026-12-08): блок «Операции» исключён.** Остаются: Подписки (с историей списаний), Цели, Статистика. Этапы перенумерованы: всего 0–7 (деплой — этап 7)
- Геймификация: только XP/уровни + прогресс-бары. Стрики и достижения (бейджи) убраны как бесполезные (2026-12-08) — не возвращать
- Фичи из бэклога в плане (2026-12-08): календарь списаний (5-й таб, часть модуля «Подписки») и детектор подорожаний (бейдж «подорожал» + уведомление бота, сводка в статистике)
- Бэклог закрыт (2026-12-08): триалы, дайджест, автоплан целей, каталог сервисов, счётчик «сэкономлено», экспорт CSV — НЕ реализуются, не предлагать снова
- Стек: TypeScript, Fastify, grammY, React + Vite + Tailwind, Prisma + SQLite, Recharts
- **Версии (этап 1):** Prisma зафиксирована на ^6 (v7 меняет генератор/конфиг — не переходить без необходимости), TypeScript ^5.9 (v7 не берём), Vite ^8 + plugin-react ^6, React ^19, Tailwind ^4, Fastify ^5
- **Модули (этап 1):** серверный модуль = `{ id, name, routes }` (`server/src/modules/types.ts`), роуты монтируются с префиксом `/api/<id>`; веб-модуль = манифест с табами `{ id, title, icon, order, component }` (component — `React.lazy`), порядок табов: Главная 0 (ядро), Подписки 10, Календарь 20, Цели 30, Статистика 40
- **Тема (этап 1):** токены `--bg/--card/--text/--hint/--accent` ссылаются на `--tg-theme-*` с фолбэками; тёмная — `prefers-color-scheme`; `telegram-web-app.js` подключён в `index.html` (он проставляет `--tg-theme-*` внутри Telegram)
- `shared` экспортирует TS-исходники (`exports: ./src/index.ts`) — сборка пакета не нужна, tsx и Vite компилируют на лету
- Модульность: контракт в `AGENTS.md`; ядро не меняем при добавлении модулей (кроме реестра и схемы БД)
- Стиль: геймификация — стрик, достижения, прогресс-бары (правила в `docs/DESIGN.md`)
- Валюты: мультивалюта, базовая — RUB; курсы frankfurter.app + ручной override (этап 6)
- Напоминания о подписках — сообщениями от бота (этап 3)

## Как проверить текущее состояние

```bash
npm install && cp server/.env.example server/.env
npm run db:migrate
npm run dev
```

- `curl localhost:3000/health` → `{"status":"ok",...}` (200)
- http://localhost:5173 — 5 табов переключаются, тема следует за системной

## Открытые вопросы / нужно от пользователя

- ~~Токен бота~~ получен (2026-12-09): бот Minty, @minty_fin_bot; лежит в `server/.env` как `BOT_TOKEN` — не выводить в ответы и не коммитить
- Домен, направленный на VPS — понадобится на этапе 7
