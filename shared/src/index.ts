import { dayParts, shiftMonths, zonedDayStart, type DateDay } from './dates';

export * from './dates';

export const CURRENCIES = ['RUB', 'USD', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const DEFAULT_CURRENCY: Currency = 'RUB';

export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  RUB: '₽',
  USD: '$',
  EUR: '€',
};

/** Форматирование суммы из целых копеек/центов: 140000 → «1 400 ₽». */
export function formatMoney(minor: number, currency: Currency): string {
  const major = minor / 100;
  const text = Number.isInteger(major)
    ? major.toLocaleString('ru-RU')
    : major.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${text} ${CURRENCY_SYMBOLS[currency]}`;
}

export const SUBSCRIPTION_CATEGORIES = [
  { id: 'video', label: 'Видео', icon: '🎬' },
  { id: 'music', label: 'Музыка', icon: '🎵' },
  { id: 'cloud', label: 'Облако и хранилище', icon: '☁️' },
  { id: 'ai', label: 'ИИ и сервисы', icon: '🤖' },
  { id: 'games', label: 'Игры', icon: '🎮' },
  { id: 'mobile', label: 'Связь', icon: '📱' },
  { id: 'sport', label: 'Спорт и здоровье', icon: '💪' },
  { id: 'education', label: 'Образование', icon: '📚' },
  { id: 'other', label: 'Другое', icon: '📦' },
] as const;

export type SubscriptionCategory = (typeof SUBSCRIPTION_CATEGORIES)[number]['id'];

export const SUBSCRIPTION_CATEGORY_IDS = SUBSCRIPTION_CATEGORIES.map((c) => c.id);

export const SUBSCRIPTION_PERIODS = ['monthly', 'yearly', 'weekly'] as const;
export type SubscriptionPeriod = (typeof SUBSCRIPTION_PERIODS)[number];

export const PERIOD_LABELS: Record<SubscriptionPeriod, string> = {
  monthly: 'ежемесячно',
  yearly: 'ежегодно',
  weekly: 'еженедельно',
};

/** Нормализация периода в месячный эквивалент (дробное; округлять после суммирования). */
export function monthlyEquivalent(amount: number, period: SubscriptionPeriod): number {
  if (period === 'yearly') return amount / 12;
  if (period === 'weekly') return (amount * 52) / 12;
  return amount;
}

/**
 * Следующая дата списания после current: сдвиг в дневной сетке timeZone
 * (current хранится как полуночный момент локального дня).
 */
export function nextChargeTs(
  current: number,
  period: SubscriptionPeriod,
  timeZone: string,
): number {
  const { y, m, d } = dayParts(current, timeZone);
  if (period === 'weekly') {
    const t = Date.UTC(y, m - 1, d + 7);
    const next = new Date(t);
    return zonedDayStart(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), timeZone);
  }
  const next = shiftMonths(y, m, d, period === 'monthly' ? 1 : 12);
  return zonedDayStart(next.y, next.m, next.d, timeZone);
}

export interface User {
  id: number;
  /** BigInt из БД, в JSON передаём строкой */
  telegramId: string;
  username: string | null;
  firstName: string;
  lastName: string | null;
  currency: Currency;
  timezone: string;
}

/** PATCH /api/me — обе части опциональны, но хотя бы одна обязательна. */
export interface UpdateMeRequest {
  currency?: Currency;
  timezone?: string;
}

export interface HealthResponse {
  status: 'ok';
  uptime: number;
}

// ---------------------------------------------------------------------------
// Подписки (этап 3)
// ---------------------------------------------------------------------------

export interface Subscription {
  id: number;
  name: string;
  category: SubscriptionCategory;
  /** Сумма в целых копейках/центах. */
  amount: number;
  currency: Currency;
  period: SubscriptionPeriod;
  /** Дата следующего списания, YYYY-MM-DD. */
  nextChargeAt: DateDay;
  /** За сколько дней напоминать (0 — только в день списания). */
  remindDays: number;
  /** Последнее списание дороже предыдущего (детектор подорожаний). */
  priceIncreased: boolean;
  /** Сумма предыдущего списания, если было минимум два. */
  previousAmount: number | null;
  createdAt: string;
}

export interface CreateSubscriptionRequest {
  name: string;
  category: SubscriptionCategory;
  amount: number;
  currency: Currency;
  period: SubscriptionPeriod;
  nextChargeAt: DateDay;
  remindDays: number;
}

export type UpdateSubscriptionRequest = Partial<CreateSubscriptionRequest>;

export interface UpcomingCharge {
  subscriptionId: number;
  name: string;
  category: SubscriptionCategory;
  /** Ближайшая дата списания, YYYY-MM-DD. */
  date: DateDay;
  amount: number;
  currency: Currency;
  period: SubscriptionPeriod;
}

/** Сводка в валюте пользователя: суммы конвертируются по курсу (этап 6, модуль exchange). */
export interface SubscriptionSummary {
  /** Валюта, в которой посчитаны суммы. */
  currency: Currency;
  /** «В месяц» — нормализация периодов, копейки. */
  monthlyTotal: number;
  yearlyTotal: number;
  activeCount: number;
  /** Списано в текущем месяце (из истории), копейки. */
  spentThisMonth: number;
  /** Предложный падеж текущего месяца: «декабре». */
  spentMonthName: string;
  /** Сколько списаний впереди до конца месяца. */
  chargesLeft: number;
  /** Сумма предстоящих списаний до конца месяца, копейки. */
  leftThisMonth: number;
  upcoming: UpcomingCharge[];
}

export interface SubscriptionListResponse {
  items: Subscription[];
  summary: SubscriptionSummary;
}

export interface SubscriptionCharge {
  id: number;
  subscriptionId: number;
  subscriptionName: string;
  category: SubscriptionCategory;
  amount: number;
  currency: Currency;
  /** Фактическая дата списания, YYYY-MM-DD. */
  chargedAt: DateDay;
  priceIncreased: boolean;
  createdAt: string;
}

export interface SubscriptionChargesResponse {
  items: SubscriptionCharge[];
}

export interface CalendarChargeEntry {
  /** День списания в месяце, YYYY-MM-DD. */
  date: DateDay;
  subscriptionId: number;
  name: string;
  category: SubscriptionCategory;
  amount: number;
  currency: Currency;
  period: SubscriptionPeriod;
  /** spent — из истории списаний; upcoming — запланировано. */
  status: 'spent' | 'upcoming';
}

export interface SubscriptionsCalendarDay {
  date: DateDay;
  /** Итог дня в валюте пользователя, копейки. */
  total: number;
  /** Уже списано за день (история), копейки. */
  spent: number;
  /** Запланировано на день, копейки. */
  upcoming: number;
}

export interface SubscriptionsCalendarResponse {
  month: string;
  /** Валюта пользователя, в которой посчитаны итоги месяца. */
  currency: Currency;
  today: DateDay;
  /** День недели 1-го числа: 0=пн … 6=вс. */
  firstWeekday: number;
  /** Итоги месяца в валюте пользователя, копейки. */
  spentTotal: number;
  upcomingTotal: number;
  /** Дни месяца, в которых есть списания. */
  days: SubscriptionsCalendarDay[];
  charges: CalendarChargeEntry[];
}

// ---------------------------------------------------------------------------
// Цели (этап 4)
// ---------------------------------------------------------------------------

export type GoalStatus = 'active' | 'closed';

export interface Goal {
  id: number;
  name: string;
  /** Эмодзи-иконка. */
  icon: string;
  /** Целевая сумма в целых копейках/центах. */
  amount: number;
  /** Накоплено (сумма пополнений), копейки. Может превышать amount — UI клампит до 100%. */
  saved: number;
  /** Валюта пользователя на момент создания цели; конвертации нет. */
  currency: Currency;
  /** Дедлайн, YYYY-MM-DD; null — без срока. */
  deadline: DateDay | null;
  status: GoalStatus;
  createdAt: string;
}

export interface GoalDeposit {
  id: number;
  goalId: number;
  /** Сумма пополнения, копейки. */
  amount: number;
  createdAt: string;
}

export interface GoalListResponse {
  /** Активные цели (по дате создания), затем закрытые (по дате закрытия). */
  items: Goal[];
}

export interface GoalDetailResponse {
  item: Goal;
  /** История пополнений, новые первыми. */
  deposits: GoalDeposit[];
}

/** POST /api/goals — валюта берётся из профиля пользователя. */
export interface CreateGoalRequest {
  name: string;
  icon: string;
  /** Целевая сумма, целые копейки (>= 1). */
  amount: number;
  /** YYYY-MM-DD; null/отсутствует — без срока. */
  deadline?: DateDay | null;
}

export type UpdateGoalRequest = Partial<CreateGoalRequest>;

/** POST /api/goals/:id/deposits */
export interface AddGoalDepositRequest {
  /** Сумма пополнения, целые копейки (>= 1). */
  amount: number;
}

/** Ответ эндпоинта пополнения: обновлённая цель + начисленный XP за пополнение. */
export interface GoalDepositResponse {
  item: Goal;
  xpAwarded: number;
}

// ---------------------------------------------------------------------------
// Мультивалюта (этап 6): кэш курсов к RUB, ручной override, конвертация сводок
// ---------------------------------------------------------------------------

/** Откуда взято значение курса: авто-загрузка из open.er-api.com или ручной override. */
export type ExchangeRateSource = 'er-api' | 'override';

export interface ExchangeRateEntry {
  /** Валюта, из которой считаем. */
  from: Currency;
  /** Всегда RUB — кэш и override хранятся только парами к базовой валюте. */
  to: Currency;
  /** Сколько `to` за 1 `from`. */
  value: number;
  /** Дата курса (календарный день сервера), YYYY-MM-DD. */
  date: string;
  source: ExchangeRateSource;
  /** ISO-момент загрузки из источника / установки override. */
  loadedAt: string;
}

/** GET /api/exchange/rates — эффективные курсы (override перекрывает кэш источника). */
export interface ExchangeRatesResponse {
  /** Дата курсов; null — кэш пуст и override не задан. */
  date: string | null;
  rates: ExchangeRateEntry[];
}

/** PUT /api/exchange/rates/:from — задать/заменить ручной override пары «from → RUB». */
export interface SetExchangeRateRequest {
  /** Сколько RUB за 1 from, > 0. */
  value: number;
}
// ---------------------------------------------------------------------------
// Геймификация (этап 4): XP и уровни — правила в docs/DESIGN.md
// ---------------------------------------------------------------------------

export const XP_REWARDS = {
  /** Добавленная подписка. */
  subscription_added: 15,
  /** Отменённая (удалённая) подписка. */
  subscription_cancelled: 30,
  /** Пополнение цели. */
  goal_deposit: 25,
  /** Цель закрыта (100% пополнений). */
  goal_completed: 200,
} as const;

export type GamificationEventType = keyof typeof XP_REWARDS;

/** GET /api/gamification/progress — для чипа уровня. */
export interface GamificationProgress {
  /** Баланс XP (сумма начислений). */
  xp: number;
  level: number;
  levelName: string;
}

// ---------------------------------------------------------------------------
// Статистика (этап 5): агрегации по истории списаний; конвертация — модуль exchange (этап 6)
// ---------------------------------------------------------------------------

/** Доля категории в донате за период. */
export interface StatsCategorySlice {
  category: SubscriptionCategory;
  label: string;
  icon: string;
  /** Сумма списаний за период, копейки. */
  total: number;
  /** Доля от итога периода, 0..1. */
  share: number;
}

/** Итог списаний месяца из истории. */
export interface StatsMonthSlice {
  /** Месяц, YYYY-MM. */
  month: string;
  /** Короткая подпись: «дек». */
  label: string;
  /** Списано за месяц в валюте пользователя, копейки. */
  total: number;
}

/** Один случай подорожания в периоде. */
export interface StatsPriceIncrease {
  subscriptionId: number;
  name: string;
  category: SubscriptionCategory;
  /** Дата списания с новой ценой, YYYY-MM-DD. */
  chargedAt: DateDay;
  /** Предыдущая сумма, копейки. */
  from: number;
  /** Новая сумма, копейки. */
  to: number;
  /** Дельта to - from, копейки. */
  diff: number;
}

/**
 * GET /api/stats?period=YYYY|all — сводки в валюте пользователя:
 * каждое списание конвертируется по курсу кэша/override (этап 6, модуль exchange).
 */
export interface StatsResponse {
  /** Запрошенный период: год «2026» или «all». */
  period: string;
  /** Валюта пользователя, в которой посчитаны суммы. */
  currency: Currency;
  /** Итог списаний периода в валюте пользователя, копейки. */
  total: number;
  /** Списания за период по категориям, по убыванию суммы. */
  categories: StatsCategorySlice[];
  /** Итоги списаний по месяцам истории в периоде, от старых к новым. */
  months: StatsMonthSlice[];
  /** Инсайт «в год»: нормализация периодов активных подписок, копейки. */
  yearlyTotal: number;
  /** Случаев подорожания в периоде. */
  increasesCount: number;
  /** Сумма дельт подорожаний (было → стало), копейки. */
  increasesTotal: number;
  /** Подорожания в периоде, новые первыми. */
  increases: StatsPriceIncrease[];
}
