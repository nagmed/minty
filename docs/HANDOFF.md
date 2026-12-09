# HANDOFF — текущее состояние Minty

Обновляется в конце каждого этапа. Последнее обновление: 2026-12-09, этап 2.

## Статус: этап 2 завершён

Сделано (этап 2 — бот и авторизация):

- **Бот** (`bot/`, grammY): `/start` отвечает приветствием и inline-кнопкой «Открыть Minty» (web_app на `WEBAPP_URL`), long polling; стартует отдельно: `npm run dev -w @minty/bot`
- **Авторизация** (ядро `server/src/auth/`): валидация initData по HMAC (ключ «WebAppData» + `BOT_TOKEN`, проверка hash и свежести auth_date, окно — сутки); хук `onRequest` на все `/api/*` — без initData отвечает 401, с валидным делает upsert User по telegramId и кладёт профиль в `request.user`; `/health` публичный
- **API профиля**: `GET /api/me` (профиль из БД), `PATCH /api/me` (валюта — только из `CURRENCIES` из shared, часовой пояс — проверка через `Intl`; иначе 400)
- **Web**: `web/src/core/api.ts` — fetch-обёртка, подставляет initData в заголовок `x-telegram-init-data` (initData берётся через `retrieveRawInitData()` из `@telegram-apps/sdk`); на «Главной» — минимальные настройки: профиль, выбор валюты, смена часового пояса; вне Telegram — чёткая подсказка про 401
- **Туннель**: `WEBAPP_URL` в `server/.env` → https://1a2cc42af19a1e.app.lhr.life (localhost.run); в vite включён `allowedHosts: true` (dev через туннель, домен ротируется)
- Проверено: 13 интеграционных проверок API (401 без initData / 200 с валидным / поддельный hash и просроченный auth_date → 401 / валидация currency и timezone → 400), User создан в SQLite, `npm run typecheck` чистый, бот работает (long polling), туннель отдаёт web и проксирует API

Ранее:

- этап 1 (каркас монорепо): npm workspaces, server (Fastify + `/health`, Prisma + SQLite, модель User), реестр модулей + заглушки, web-shell с табами из манифестов, тема Telegram, `shared` как TS-исходники
- этап 0: репозиторий на GitHub (приватный, `main`), документация, дизайн-макет `design/mockup.html`

## Следующий этап: 3 — Модуль «Подписки»

Что делать: раздел «Этап 3» в `docs/PLAN.md`. Опора для этапа 3:

- Авторизация уже готова: в любом модульном роуте профиль — `req.user` (id, telegramId, currency, timezone)
- Общие константы категорий/валют — в `@minty/shared`
- Уведомления от бота: паттерн отправки — `bot.api.sendMessage(telegramId, …)` (экземпляр бота поднимать в модуле бота, этап 3 — jobs/planировщик)
- Суммы хранить копейками/центами целыми числами (обсудить в чате этапа 3)

## Ключевые решения (не пересматривать без запроса пользователя)

- **Scope (2026-12-08): блок «Операции» исключён.** Остаются: Подписки (с историей списаний), Цели, Статистика. Этапы перенумерованы: всего 0–7 (деплой — этап 7)
- Геймификация: только XP/уровни + прогресс-бары. Стрики и достижения (бейджи) убраны как бесполезные (2026-12-08) — не возвращать
- Фичи из бэклога в плане (2026-12-08): календарь списаний (5-й таб, часть модуля «Подписки») и детектор подорожаний (бейдж «подорожал» + уведомление бота, сводка в статистике)
- Бэклог закрыт (2026-12-08): триалы, дайджест, автоплан целей, каталог сервисов, счётчик «сэкономлено», экспорт CSV — НЕ реализуются, не предлагать снова
- Стек: TypeScript, Fastify, grammY, React + Vite + Tailwind, Prisma + SQLite, Recharts
- **Версии (этап 1):** Prisma зафиксирована на ^6 (v7 меняет генератор/конфиг — не переходить без необходимости), TypeScript ^5.9 (v7 не берём), Vite ^8 + plugin-react ^6, React ^19, Tailwind ^4, Fastify ^5
- **Модули (этап 1):** серверный модуль = `{ id, name, routes }` (`server/src/modules/types.ts`), роуты монтируются с префиксом `/api/<id>`; веб-модуль = манифест с табами `{ id, title, icon, order, component }` (component — `React.lazy`), порядок табов: Главная 0 (ядро), Подписки 10, Календарь 20, Цели 30, Статистика 40
- **Тема (этап 1):** токены `--bg/--card/--text/--hint/--accent` ссылаются на `--tg-theme-*` с фолбэками; тёмная — `prefers-color-scheme`; `telegram-web-app.js` подключён в `index.html` (он проставляет `--tg-theme-*` внутри Telegram)
- **Авторизация (этап 2):** initData — в заголовке `x-telegram-init-data` на каждый запрос; хук в ядре `server/src/auth/index.ts` закрывает все `/api/*` (модули авторизацию не трогают); User upsert по telegramId на каждый запрос, профиль — в `req.user`; окно свежести auth_date — сутки
- **Секреты (этап 2):** единая точка — `server/.env` (`BOT_TOKEN`, `WEBAPP_URL`); бот читает его напрямую (`dotenv` с путём `../../server/.env`), фейковых юзеров в dev нет — вне Telegram чёткий 401
- **Web API (этап 2):** единая точка — `web/src/core/api.ts` (заголовок + JSON + `ApiError`); initData — `retrieveRawInitData()` из `@telegram-apps/sdk`
- **Vite dev (этап 2):** `server.allowedHosts: true` — туннели дают новый домен при каждом запуске
- **Проверка на устройстве (этап 2):** на телефон отдаём production-сборку (`npm run build -w @minty/web` + `npm run preview -w @minty/web`, превью на том же :5173 с прокси /api) — dev-сервер Vite тянет ~150 запросов, бесплатные туннели это не вывозят (загрузка зависает на середине)
- `shared` экспортирует TS-исходники (`exports: ./src/index.ts`) — сборка пакета не нужна, tsx и Vite компилируют на лету
- Модульность: контракт в `AGENTS.md`; ядро не меняем при добавлении модулей (кроме реестра и схемы БД)
- Валюты: мультивалюта, базовая — RUB; курсы frankfurter.app + ручной override (этап 6)
- Напоминания о подписках — сообщениями от бота (этап 3)

## Как проверить текущее состояние

```bash
npm install && cp server/.env.example server/.env   # вписать BOT_TOKEN, WEBAPP_URL
npm run db:migrate
npm run dev                  # server :3000 + web :5173 (браузер)
npm run build -w @minty/web && npm run preview -w @minty/web   # :5173 для туннеля/телефона
ssh -R 80:localhost:5173 serveo.net                            # туннель; URL → WEBAPP_URL
npm run dev -w @minty/bot      # бот, отдельный терминал
```

- `curl localhost:3000/health` → `{"status":"ok",...}` (200)
- `curl localhost:3000/api/me` → 401 (без initData)
- с валидным initData в заголовке `x-telegram-init-data` → `GET/PATCH /api/me` → 200
- http://localhost:5173 — табы переключаются; на «Главной» настройки профиля
- в Telegram: `/start` у @minty_fin_bot → кнопка «Открыть Minty» → Mini App по HTTPS-туннелю

## Открытые вопросы / нужно от пользователя

- Домен, направленный на VPS — понадобится на этапе 7
- Туннель на этой машине: `cloudflared` падает (Go-DNS читает пустой `/etc/resolv.conf` и стучится в `[::1]:53`); `localhost.run` на бесплатном тарифе жёстко троттлит (бандл 280 КБ не докачивается). Рабочая связка: **serveo** (`ssh -R 80:localhost:5173 serveo.net`) + `vite preview` production-сборки. Если DNS починится — можно вернуться к cloudflared
