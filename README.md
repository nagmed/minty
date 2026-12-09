# Minty 💰

Финансовый трекер — Telegram Mini App: мониторинг подписок с историей списаний, цели накопления, статистика. С геймификацией: уровни, прогресс-бары.

## Документация

- `AGENTS.md` — правила проекта и архитектура (читается AI-ассистентом автоматически в каждом чате)
- `docs/PLAN.md` — этапы разработки с чекбоксами
- `docs/HANDOFF.md` — текущее состояние и точка продолжения работы
- `docs/DESIGN.md` — дизайн-система
- `design/mockup.html` — интерактивный макет (открыть в браузере)

## Разработка

Проект ведётся поэтапно: один этап = один чат. Точка входа для продолжения работы — `docs/HANDOFF.md`.

### Запуск локально

Требуется Node.js ≥ 20.

```bash
npm install                 # зависимости всех workspace
cp server/.env.example server/.env   # вписать BOT_TOKEN и WEBAPP_URL
npm run db:migrate          # Prisma: создать/обновить SQLite-базу
```

### Бот и туннель (dev)

Mini App открывается Telegram только по HTTPS, поэтому локально нужен туннель. На устройство отдаём **production-сборку через превью**: dev-сервер Vite делает ~150 запросов модулей, бесплатные туннели их не тянут (загрузка виснет на середине).

```bash
npm run build -w @minty/web      # собрать бандл
npm run preview -w @minty/web    # отдать его на :5173 (прокси /api → server)
```

```bash
ssh -R 80:localhost:5173 serveo.net
# альтернатива: cloudflared tunnel --url http://localhost:5173
# (на некоторых машинах cloudflared падает из-за Go-DNS — тогда serveo/localhost.run)
```

Полученный `https://…` URL вписать в `WEBAPP_URL` в `server/.env` (домен меняется при перезапуске туннеля — тогда обновить URL и перезапустить бота). Далее:

```bash
npm run dev                 # server (localhost:3000) + web (localhost:5173) — работа в браузере
npm run dev -w @minty/bot   # бот в отдельном терминале (long polling)
```

- API: http://localhost:3000/health
- Mini App (dev): http://localhost:5173 (прокси `/api` и `/health` → server)
- Проверка: в Telegram `/start` у @minty_fin_bot → кнопка «Открыть Minty»
- Вне Telegram запросы к `/api/*` отвечают 401 — авторизация только по initData (профиль и настройки: `GET/PATCH /api/me`)
- Проверка типов: `npm run typecheck`
