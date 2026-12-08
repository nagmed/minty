export const CURRENCIES = ['RUB', 'USD', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const DEFAULT_CURRENCY: Currency = 'RUB';

export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  RUB: '₽',
  USD: '$',
  EUR: '€',
};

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

export interface HealthResponse {
  status: 'ok';
  uptime: number;
}
