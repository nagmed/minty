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

Mini App открывается Telegram только по HTTPS, поэтому локально нужен туннель на веб-сервер:

```bash
cloudflared tunnel --url http://localhost:5173
# альтернатива без установки: ssh -R 80:localhost:5173 nokey@localhost.run
```

Полученный `https://…` URL вписать в `WEBAPP_URL` в `server/.env` (у бесплатных туннелей он меняется при каждом перезапуске). Далее:

```bash
npm run dev                 # server (localhost:3000) + web (localhost:5173)
npm run dev -w @minty/bot   # бот в отдельном терминале (long polling)
```

- API: http://localhost:3000/health
- Mini App (dev): http://localhost:5173 (прокси `/api` и `/health` → server)
- Проверка: в Telegram `/start` у @minty_fin_bot → кнопка «Открыть Minty»
- Вне Telegram запросы к `/api/*` отвечают 401 — авторизация только по initData (профиль и настройки: `GET/PATCH /api/me`)
- Проверка типов: `npm run typecheck`
