# HANDOFF — текущее состояние Minty

Обновляется в конце каждого этапа. Последнее обновление: 2026-12-11, этап 6.

## Статус: этап 6 завершён

Сделано (этап 6 — мультивалюта):
- **Модуль `exchange`** (`server/src/modules/exchange/`: `manifest.ts`, `service.ts`, `routes.ts`; одна строка в `registry.ts`, ядро не менялось):
  - Курсы к базовой RUB из **open.er-api.com** (`GET https://open.er-api.com/v6/latest/RUB`, без ключа, обновление ~00:00 UTC) вместо frankfurter.app — у последнего нет RUB (ECB с 2022 не публикует; проверено 2026-12-10: `/currencies` без RUB, запрос с RUB → `not found`; вариант «заменить на er-api» выбрал пользователь).
  - Таблицы с префиксом `exchange_` (миграция `20261209212901_exchange_rates`): `exchange_rate` (кэш: `from`, `date` YYYY-MM-DD локального дня сервера, `value` Float — сколько RUB за 1 единицу, `loadedAt`; unique `from+date`) и `exchange_rate_override` (`from` unique, `value`, `setAt`).
  - REST: `GET /api/exchange/rates` (эффективные курсы с `source: 'er-api'|'override'`), `PUT /api/exchange/rates/:from {"value": N}` (`from ∈ CURRENCIES \ {RUB}`), `DELETE /api/exchange/rates/:from` (сброс override → возвращается курс источника).
- **Конвертация вместо фильтра `currency === user.currency`:** `resolveRates()` + `convertMinor()` из `exchange/service.ts` импортируются модулями «Подписки» и «Статистика» (паттерн сервиса геймификации). Точки: `buildSummary` (monthlyTotal, yearlyTotal, spentThisMonth, chargesLeft/leftThisMonth), календарь (`spentTotal`, `upcomingTotal`, итоги дней), статистика (`total`, `categories`, `months`, `yearlyTotal`, `increases` «было → стало»). Цели не тронуты. В списках (`upcoming`, `charges`) показываем исходную сумму/валюту.
- **Общие типы** `ExchangeRateEntry`, `ExchangeRatesResponse`, `SetExchangeRateRequest` — в `shared`.
- Проверено: `npm run typecheck` чистый (4 пакета). Curl реального юзера (RUB): на курсе 2026-12-10 (EUR/RUB 90.71940488) ChatGPT Plus €20/год даёт 151,20 ₽/мес в `monthlyTotal` (89820 коп), ближайшее списание 28 дек = 181439 коп (2000 × 90.71940488 = 181438.81 → round), `yearlyTotal` 1077840 коп; stats total 74700 коп, подорожание Spotify 19900→29900. На курсе 2026-12-11 (EUR/RUB 89.58967927) сводка пересчиталась в 89632 / 179179 коп. Override EUR=120/USD=100 → 94700 / 240000 / 1136400 коп, DELETE возвращает курс источника. Кэш: повторные вызовы не дёргают API (`loadedAt` не меняется, ~1 мс против ~190 мс), смена календарного дня перечитывает (проверено и вызовом сервиса, и естественным переходом на 2026-12-11). Изоляция: юзер 424242 (USD) — сводки в USD (создана синтетическая подписка €10/мес → 1086 USD центов по кросс-курсу; реальный юзер не изменился); без initData → 401. На телефонном вьюпорте (iPhone 14 Pro, serveo-туннель): дашборд, календарь и «Статистика» рендерятся с конвертацией, тёмная и светлая темы читаемы.

Ранее:

- этап 5 (статистика): `GET /api/stats?period=YYYY|all` — донат по категориям (Recharts), бары по месяцам, инсайт «в год», сводка подорожаний «было → стало»; экран «Статистика» (таб order 40). Таблиц не добавлено, агрегации по `subscriptions_charge`.
- этап 4 (цели + геймификация): API CRUD целей и пополнений (цель закрывается на 100%), журнал XP + уровни с названиями; экран «Цели» с градиентными барами и FAB-формой; чип уровня и мини-цели на дашборде
- этап 3 (подписки): API CRUD + сводка одним запросом, история списаний с детектором подорожаний, календарь месяца; планировщик в боте (напоминания, автосписания, catch-up, идемпотентность); экраны «Подписки»/«Календарь», дашборд с hero
- этап 2 (бот и авторизация): grammY `/start` с кнопкой Mini App; валидация initData (HMAC, окно сутки); auth-хук на все `/api/*` (upsert User, `req.user`); `GET/PATCH /api/me`; `web/src/core/api.ts`; production-сборка через `build` + `preview` на :5173
- этап 1 (каркас монорепо): npm workspaces, Fastify + Prisma + SQLite, реестр модулей, web-shell с табами из манифестов, тема Telegram
- этап 0: репозиторий, документация, дизайн-макет

## Текущий этап: 7 — Деплой на Cloudflare (Free, 0 ₽/мес)

**Решение пользователя (2026-12-12):** от VPS отказались в пользу Cloudflare Free — цель «0 затрат и автономно».
Точка отката на код до миграции — тег `pre-cloudflare` (`f419b0a`).

Что делаем (раздел «Этап 7» в `docs/PLAN.md`):
- Бэкенд: Fastify + Prisma + SQLite → **Hono + Drizzle ORM + Cloudflare D1** на **Cloudflare Workers**.
- Фронтенд: статика `web/dist` раздаётся тем же Worker через **Workers Static Assets** (`*.workers.dev`, один домен с API, CORS не нужен).
- Бот: grammY long polling → **webhook** (`/bot/webhook`), `node-cron` → **Cron Trigger** (`* * * * *`) в том же Worker.
- Схема БД выносится в `@minty/shared/schema` (нужна и `server`, и `bot`); имена таблиц/колонок и формат дат (integer ms) сохраняются для прямого импорта `dev.db` в D1.
- День кэша курсов в `exchange` становится UTC-днём (на Workers нет локального TZ хоста; er-api обновляется ~00:00 UTC).

## Ключевые решения (не пересматривать без запроса пользователя)

- **Деплой (этап 7, 2026-12-12): Cloudflare Free вместо VPS.** Цель пользователя — 0 ₽/мес и ноль администрирования. Один Worker (`minty`) отдаёт статику `web/dist` (Workers Static Assets, `run_worker_first` только для `/api/*`, `/health`, `/bot/*`), REST API на **Hono 5** (валидация — Zod 4 через `server/src/validation.ts`), webhook бота (`/bot/webhook`, защита заголовком `X-Telegram-Bot-Api-Secret-Token`) и Cron Trigger (`* * * * *`). БД — **Cloudflare D1** через **Drizzle ORM** (`shared/src/schema.ts`, subpath `@minty/shared/schema` — фронтенд его не импортирует). Prisma, Fastify, `node-cron`, `dotenv` удалены.
- **Совместимость данных с Prisma:** таблицы и колонки в D1 сохраняют имена Prisma (`User`, `subscriptions_*`, `goals_*`, `gamification_event`, `exchange_*`), даты — `integer(..., { mode: 'timestamp_ms' })` (миллисекунды), булевы — `0/1`. Дамп данных из `dev.db` импортируется напрямую. День кэша курсов — **UTC** (`exchange/service.ts`).
- **Бот на Workers:** `getBot(env)` в `@minty/bot` лениво вызывает `bot.init()` один раз на изолят (в serverless нет `bot.start()`); `timeoutSeconds: 10`. Планировщик `runSchedulerTick(db, bot)` читает юзеров и подписки двумя запросами (без N+1). В `shared/src/dates.ts` добавлен кэш `Intl.DateTimeFormat` (лимит Workers Free — 10 мс CPU на запрос).
- **Прод-адрес:** `https://minty.nagmed2617.workers.dev` (account `nagmed2617@gmail.com`, D1 `minty-db` в регионе EEUR). Проверено извне (check-host.net из HK/IL/IR): `/health` → 200 OK за ~0,3 с; данные из `dev.db` перенесены в удалённую D1.
- **Важно про доступ из РФ:** у пользователя напрямую (без VPN) провайдер/ТСПУ блокирует `*.workers.dev` и `api.telegram.org` (TCP/TLS-таймаут; `cloudflare.com` при этом открывается). С VPN Mini App открывается. Чтобы Minty открывался у российских пользователей без VPN, нужен собственный домен на Cloudflare (custom domain не попадает под блокировку SNI `*.workers.dev`). Секреты и webhook настраиваются скриптами `server/scripts/push-secrets.mjs` и `server/scripts/setup-webhook.mjs` (читают `server/.env`, токены не печатают).

- **Scope (2026-12-08): блок «Операции» исключён.** Остаются: Подписки (с историей списаний), Цели, Статистика. Этапы перенумерованы: всего 0–7 (деплой — этап 7)
- Геймификация: только XP/уровни + прогресс-бары. Стрики и достижения (бейджи) убраны как бесполезные (2026-12-08) — не возвращать
- Фичи из бэклога в плане (2026-12-08): календарь списаний (5-й таб, часть модуля «Подписки») и детектор подорожаний (бейдж «подорожал» + уведомление бота, сводка в статистике)
- Бэклог закрыт (2026-12-08): триалы, дайджест, автоплан целей, каталог сервисов, счётчик «сэкономлено», экспорт CSV — НЕ реализуются, не предлагать снова
- Стек: TypeScript, Fastify, grammY, React + Vite + Tailwind, Prisma + SQLite, Recharts
- **Версии (этап 1):** Prisma зафиксирована на ^6 (v7 меняет генератор/конфиг — не переходить без необходимости), TypeScript ^5.9 (v7 не берём), Vite ^8 + plugin-react ^6, React ^19, Tailwind ^4, Fastify ^5
- **Модули (этап 1):** серверный модуль = `{ id, name, routes }`, роуты на `/api/<id>`; веб-модуль = манифест с табами; порядок: Главная 0, Подписки 10, Календарь 20, Цели 30, Статистика 40
- **Тема (этап 1):** токены `--bg/--card/--text/--hint/--accent` → `--tg-theme-*` с фолбэками; светлая/тёмная обязательны
- **Авторизация (этап 2):** initData в заголовке `x-telegram-init-data`; хук в ядре `server/src/auth/index.ts` закрывает все `/api/*`; User upsert по telegramId; окно свежести auth_date — сутки
- **Секреты (этап 2):** единая точка — `server/.env`; бот читает его напрямую (`dotenv` с путём `../../server/.env`); вне Telegram — чёткий 401
- **Web API (этап 2):** единая точка — `web/src/core/api.ts`; initData — `retrieveRawInitData()` из `@telegram-apps/sdk`
- **Vite dev (этап 2):** на устройство отдаём production-сборку (`build` + `preview` на :5173); `allowedHosts: true`
- **Даты списаний (этап 3):** храним UTC-момент полуночи локального дня в timezone пользователя (`zonedDayStart`); вся математика — в дневной сетке tz (сдвиг monthly/yearly с клампом дня: 31 янв → 28 фев). Хелперы — `shared/src/dates.ts` (Intl, без зависимостей)
- **Суммы (этап 3):** целые копейки/центы (int). Сводки подписок и статистики с этапа 6 — в валюте пользователя с конвертацией; цели — без конвертации (всегда в валюте пользователя)
- **Планировщик (этап 3):** живёт в боте (`bot/src/scheduler.ts`), node-cron `* * * * *`; напоминания/списания считаются по локальному дню tz пользователя; отправка — в первую минуту наступления локального дня (00:00–00:05); бот должен работать непрерывно (на локальной машине — dev-запуск, в проде — VPS, этап 7)
- **FAB (этап 3):** минимальное касание ядра — `App.tsx` диспатчит `CustomEvent('minty:fab')`; экран модуля слушает и открывает форму. Экран смонтирован только когда таб активен, так что слушать можно безусловно
- **Цели (этап 4):** дедлайн опционален, хранится как UTC-момент полуночи локального дня (паттерн дат этапа 3); создание/закрытие цели иные статусы не даёт — XP только за 4 действия из DESIGN.md
- **Геймификация (этап 4):** XP — журнал событий `gamification_event`, баланс = сумма. Паттерн начисления: серверный модуль `gamification` с сервисом `awardXp`, который импортируют модули «Подписки» и «Цели» (каждый модуль отвечает за свои точки начисления). Уровень и названия — чистые функции в сервисе, на клиенте только отображение из API
- **Отмена подписки (этап 4):** мягкую отмену (флаг cancelled_at) НЕ вводим — отмена = удаление из этапа 3, +30 XP начисляется в DELETE-роуте
- **Закрытие цели (этап 4):** страж от гонки — `updateMany({ where: { id, status: 'active' } })`, +200 XP только если `count === 1`. Прогресс UI клампится до 100% (сервер хранит фактическую сумму пополнений)
- **Тестовый initData (этап 4):** `server/scripts/sign-init-data.mjs <telegramId> [username] [--raw]` подписывает initData бот-токеном для curl-проверок; в .env тестовые юзера: 424242 (USD, синтетический), 304009654 (реальный, RUB — ему уходят сообщения бота)
- **Статистика (этап 5):** один эндпоинт `GET /api/stats?period=YYYY|all` отдаёт всё для экрана (донат/бары/инсайт/подорожания) — сводка одним запросом, как у подписок. Донат считается по фактическим списаниям периода (не по плану/эквивалентам). Месяцы — только с историей, от старых к новым. Подорожания: «было» = предыдущее списание подписки, а не текущая сумма подписки
- **Recharts (этап 5):** версия 3.11.3 — первая мажорная линия с поддержкой React 19 (peer `^19`), ставится только в `@minty/web`; код-сплиттинг по экранам спасает от раздувания главного бандла (StatsScreen ~116 КБ gzip отдельным чанком)
- **Цвета доната (этап 5):** фиксированная палитра `DONUT_COLORS` в экране (не tg-тема) — контрастна на карточке обеих тем; бары — `var(--accent)` из темы
- **initData вне Telegram (этап 5):** `@telegram-apps/sdk` v3 `retrieveRawInitData()` требует ПОЛНЫХ launch-параметров в URL (`tgWebAppPlatform`, `tgWebAppVersion`, `tgWebAppBotId`, `tgWebAppThemeParams`, …), а не только `tgWebAppData`; tgWebAppData кладётся ДВОЙНО-закодированным (encodeURIComponent от уже percent-encoded initData). Так проверяем Mini App в браузере с эмуляцией телефона. `--raw` из sign-init-data годится только для ASCII-имён: с кириллицей Node http читает заголовки как latin1 и HMAC не сходится — везде использовать дефолтный (encoded) вывод скрипта
- `shared` экспортирует TS-исходники (`exports: ./src/index.ts`) — сборка пакета не нужна
- **Валюты (этап 6):** мультивалюта, базовая — RUB. Источник — **open.er-api.com** (решение пользователя 2026-12-10: frankfurter.app не отдаёт RUB, потому что ECB с 2022 его исключил; ЦБ РФ рассматривался как альтернатива, выбран er-api как единый источник). API отдаёт `rates.X` = сколько X за 1 RUB → кэшируем инверсию `1 / rates.X` («RUB за 1 X»).
- **Кэш курсов и TTL (этап 6):** таблица `exchange_rate` (`from`, `date` YYYY-MM-DD локального дня сервера, `value` Float, `loadedAt`; unique `from+date`). TTL — календарный день сервера: при чтении, если за сегодня нет строки хотя бы по одной валюте из `CURRENCIES \ {RUB}`, один запрос к er-api пополняет кэш (upsert за сегодня); строки прошлых дней не удаляем. Таблица `exchange_rate_override` (`from` unique, `value`, `setAt`) — бессрочный ручной override.
- **Приоритет курсов и доступ (этап 6):** override > кэш er-api > нет курса. Хабовые пары только к RUB; кросс-курс A→B = `rate[A] / rate[B]`. Модель доступа открытая (мультипользовательность): курсы общие для всех юзеров, без `userId` — любой авторизованный юзер может задать/сбросить override (осознанное упрощение для dev; при появлении админки ограничить).
- **Округление (этап 6):** каждая позиция конвертируется в целые копейки/центы и округляется поэлементно (`Math.round`), итоги — сумма округлённых (`leftThisMonth` = число вхождений × округлённая сумма подписки; `yearlyTotal` = `monthlyTotal × 12`).
- **Отсутствие курса (этап 6):** нет ни кэша, ни override (например, er-api недоступен при пустом кэше) → `convertMinor` возвращает `null`, позиция исключается из сумм (ровно как раньше фильтр валюты); 500 не бросаем. В списках (`upcoming`, `charges` календаря) запись остаётся с исходной суммой/валютой. Подорожание «было → стало» пропускается, если не конвертируется любая из двух сумм.
- **Точки конвертации (этап 6):** `buildSummary` в подписках, календарь (`spentTotal`, `upcomingTotal`, итоги дней), статистика (`total`, `categories`, `months`, `yearlyTotal`, `increases`). Цели НЕ конвертируются. Сервис — `server/src/modules/exchange/service.ts` (`resolveRates`, `convertMinor`), импортируют подписки и статистика.
- Напоминания о подписках — сообщениями от бота (этап 3)

## Как проверить текущее состояние

```bash
npm install && cp server/.env.example server/.env   # вписать BOT_TOKEN, WEBAPP_URL
npm run db:migrate                                   # миграции init + subscriptions + goals_gamification + exchange_rates
npm run dev                  # server :3000 + web :5173 (браузер)
npm run build -w @minty/web && npm run preview -w @minty/web   # :5173 для туннеля/телефона
ssh -R 80:localhost:5173 serveo.net                            # туннель; URL → WEBAPP_URL
npm run dev -w @minty/bot      # бот + планировщик, отдельный терминал
```

- `curl localhost:3000/health` → 200; `curl localhost:3000/api/goals` → 401 без initData
- curl с подписанным initData: `INIT=$(node server/scripts/sign-init-data.mjs 424242)`
  - CRUD: `GET/POST /api/goals`, `GET/PATCH/DELETE /api/goals/:id`; пополнение `POST /api/goals/:id/deposits {"amount":N}`; при сумме ≥ цели статус → `closed`
  - XP: `GET /api/gamification/progress` — после создания подписки +15, удаления +30, пополнения +25, закрытия цели +200; уровень растёт по формуле
  - Статистика: `GET /api/stats` (текущий год), `GET /api/stats?period=all`, `GET /api/stats?period=2025`; сверять `total/categories/months` с `SELECT` по `subscriptions_charge` юзера (с конвертацией в валюту юзера), `yearlyTotal` = Σ convert(monthlyEquivalent)×12 по всем подпискам; `period=abc` → 400
  - Курсы: `GET /api/exchange/rates` (догружает кэш за сегодня, `source: er-api|override`); override: `PUT /api/exchange/rates/EUR {"value": 95.5}` → `DELETE /api/exchange/rates/EUR` сбрасывает к источнику; `GBP`/`value<=0` → 400. Сводки: `GET /api/subscriptions/summary`, `GET /api/subscriptions/calendar?month=YYYY-MM`
- в Telegram: `/start` у @minty_fin_bot → «Открыть Minty» → Главная с чипом «⭐ Ур. N · …» и блоком «Цели»; таб «Цели» — карточки с градиентными барами, «Пополнить», FAB «+» создаёт цель; таб «Статистика» — донат с легендой, бары по месяцам, инсайт «в год» (включая подписки в USD/EUR) + сводка подорожаний, переключение периода

## Открытые вопросы / нужно от пользователя

- **Время отправки напоминаний:** сейчас в первую минуту локального дня (00:00–00:05). Может, удобнее утро (например 09:00 локального)? Решение за пользователем
- Домен, направленный на VPS — понадобится на этапе 7
- Туннель на этой машине: рабочая связка — **serveo** + `vite preview`. serveo без SSH-ключа выдаёт новый URL на каждый реконнект (анонимный туннель живёт ровно 10 мин) — WEBAPP_URL приходится обновлять в .env и перезапускать бота; причём ssh-сессия после `Port forwarding ... expired` остаётся живой и цикл реконнекта сам не срабатывает — нужно убить ssh-процесс. Для стабильного поддомена нужен ssh-ключ, зарегистрированный в serveo (решение за пользователем). Также на ноутбуке после сна вотчеры tsx иногда умирают — проверять `ps`/`curl :3000/health` и `:5173` перед тестами
