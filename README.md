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
cp server/.env.example server/.env
npm run db:migrate          # Prisma: создать/обновить SQLite-базу
npm run dev                 # server (localhost:3000) + web (localhost:5173)
```

- API: http://localhost:3000/health
- Mini App (dev): http://localhost:5173 (прокси `/api` и `/health` → server)
- Проверка типов: `npm run typecheck`
