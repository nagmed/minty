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

/** Сводка считается только по подпискам в валюте пользователя — без конвертации (этап 6). */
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
