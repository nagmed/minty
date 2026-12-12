# Minty 💰

Финансовый трекер — Telegram Mini App: мониторинг подписок с историей списаний, цели накопления, статистика. С геймификацией: уровни, прогресс-бары. Мультивалюта (RUB/USD/EUR).

Работает на **Cloudflare Free** — **0 ₽/мес**, без VPS и покупки домена.

## Стек

- `server/` — Cloudflare Workers + Hono, Drizzle ORM + Cloudflare D1 (SQLite), валидация Zod, авторизация по Telegram initData (Web Crypto)
- `bot/` — grammY: webhook (`/bot/webhook`) + планировщик напоминаний и автосписаний через Cron Trigger (`* * * * *`)
- `web/` — React + Vite + Tailwind + Recharts, `@telegram-apps/sdk`; статика раздаётся тем же Worker через Workers Static Assets
- `shared/` — общие типы, константы, даты (`@minty/shared`) и Drizzle-схема БД (`@minty/shared/schema`)

## Документация

- `AGENTS.md` — правила проекта и архитектура (читается AI-ассистентом автоматически в каждом чате)
- `docs/PLAN.md` — этапы разработки с чекбоксами
- `docs/HANDOFF.md` — текущее состояние и точка продолжения работы
- `docs/DESIGN.md` — дизайн-система
- `design/mockup.html` — интерактивный макет (открыть в браузере)

## Локальная разработка

Требуется Node.js ≥ 20 (для Hono 5 и Wrangler 4 рекомендуется Node ≥ 22.12).

```bash
npm install
cp server/.env.example server/.env   # вписать BOT_TOKEN и WEBAPP_URL
npm run db:migrate                   # применить SQL-миграции к локальной D1 (.wrangler/state)
```

Запуск Worker (API + бот + статика из `web/dist` на `:8787`) и Vite (`:5173`, прокси `/api`, `/health`, `/bot` → `:8787`):

```bash
npm run build -w @minty/web   # собрать статику, чтобы Worker мог её отдать
npm run dev                   # wrangler dev (:8787) + vite (:5173)
```

Для проверки на телефоне через туннель соберите production-бандл и отдавайте превью:

```bash
npm run build -w @minty/web && npm run preview -w @minty/web
cloudflared tunnel --url http://localhost:5173   # или: ssh -R 80:localhost:5173 serveo.net
```

Полученный `https://…` URL укажите в `WEBAPP_URL` в `server/.env` и перезапустите `npm run dev`.

Полезные команды:

```bash
npm run typecheck          # проверка типов всех workspace
npm run db:generate        # сгенерировать SQL-миграцию из shared/src/schema.ts
npm run db:migrate         # применить миграции к локальной D1
curl "http://localhost:8787/cdn-cgi/local/scheduled"   # вручную запустить тик планировщика
node server/scripts/sign-init-data.mjs 424242          # подписать тестовый initData для curl
```

Проверка API:

```bash
curl localhost:8787/health                       # {"status":"ok","uptime":0}
curl localhost:8787/api/goals                    # 401 без initData
INIT=$(node server/scripts/sign-init-data.mjs 424242)
curl -H "x-telegram-init-data: $INIT" localhost:8787/api/me
```

## Деплой на Cloudflare (бесплатно)

Понадобится бесплатный аккаунт [Cloudflare](https://dash.cloudflare.com/sign-up) (банковская карта не нужна). Все команды выполняются из корня репозитория.

### 1. Вход в Cloudflare

```bash
npx wrangler login
```

Откроется браузер — войдите в аккаунт Cloudflare и подтвердите доступ Wrangler.

### 2. Создание базы D1

```bash
npx wrangler d1 create minty-db
```

В выводе будет `database_id = "…"`. Вставьте его в `wrangler.toml` в секцию `[[d1_databases]]` вместо заглушки `00000000-0000-0000-0000-000000000000`.

Примените миграции к удалённой базе:

```bash
npm run db:migrate:remote
```

### 3. Первый деплой и адрес Mini App

```bash
npm run deploy
```

Wrangler напечатает адрес Worker, например `https://minty.<ваш-поддомен>.workers.dev`.
Укажите этот адрес в `wrangler.toml`:

```toml
[vars]
WEBAPP_URL = "https://minty.<ваш-поддомен>.workers.dev"
```

### 4. Секреты бота

Сгенерируйте секрет для webhook и впишите его в `BOT_WEBHOOK_SECRET` в `server/.env` (рядом с уже заполненным `BOT_TOKEN`):

```bash
openssl rand -hex 32
```

Загрузите оба секрета из `server/.env` в Worker одной командой (токены не выводятся в терминал):

```bash
node server/scripts/push-secrets.mjs
```

Пересоберите и задеплойте с новым `WEBAPP_URL`:

```bash
npm run deploy
```

### 5. Привязка webhook бота в Telegram

Скрипт прочитает `BOT_TOKEN`, `BOT_WEBHOOK_SECRET` и `WEBAPP_URL` из `server/.env` и зарегистрирует webhook (выполнить один раз; при смене домена или секрета — повторить):

```bash
node server/scripts/setup-webhook.mjs https://minty.<ваш-поддомен>.workers.dev
```

В выводе `url` должен совпадать с адресом Worker, а `last_error_message` быть `null`.

### 6. Кнопка Mini App в @BotFather

1. Откройте [@BotFather](https://t.me/BotFather) → `/mybots` → выберите бота.
2. **Bot Settings → Menu Button → Configure/Edit menu button URL** (или **Mini Apps → New/Edit App**).
3. Укажите `https://minty.<ваш-поддомен>.workers.dev` и название кнопки `Открыть Minty`.

Готово: в Telegram отправьте боту `/start` — появится кнопка «Открыть Minty», а напоминания и автосписания будет выполнять Cron Trigger Cloudflare.

### 7. Перенос существующих данных из локального SQLite (опционально)

Если нужно перенести данные из старой базы Prisma (`server/prisma/dev.db`) в D1:

```bash
mkdir -p .wrangler
sqlite3 server/prisma/dev.db \
  ".dump User subscriptions_subscription subscriptions_charge goals_goal goals_deposit gamification_event exchange_rate exchange_rate_override" \
  | grep -E '^(INSERT INTO|DELETE FROM)' > .wrangler/seed.sql
npx wrangler d1 execute minty-db --remote --file=.wrangler/seed.sql
```

## Обновление после изменений кода

```bash
npm run typecheck
npm run deploy
```

Если менялась схема БД: `npm run db:generate` → проверить SQL в `server/migrations/` → `npm run db:migrate:remote` → `npm run deploy`.
