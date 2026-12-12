import { eq, sql } from 'drizzle-orm';
import { CURRENCIES, type Currency } from '@minty/shared';
import { exchangeRateOverrides, exchangeRates, type Db } from '@minty/shared/schema';

/**
 * Источник курсов — open.er-api.com (ExchangeRate-API, без ключа, дневные
 * обновления ~00:00 UTC). База — RUB.
 */
const ER_API_URL = 'https://open.er-api.com/v6/latest/RUB';

/** Валюты, для которых нужен курс к RUB. */
const RATED_CURRENCIES = CURRENCIES.filter((c) => c !== 'RUB');

export interface ResolvedRates {
  /** Календарная дата курсов (UTC-день), YYYY-MM-DD; null — кэш пуст. */
  date: string | null;
  /** Курс «RUB за 1 единицу» по валютам; RUB в мапе нет — считается 1. */
  toRub: Map<string, number>;
}

/** Календарный день в UTC, YYYY-MM-DD (на Workers нет локального TZ хоста; er-api обновляется ~00:00 UTC). */
export function todayStr(now = Date.now()): string {
  const d = new Date(now);
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${m}-${day}`;
}

interface ErApiResponse {
  result?: string;
  base_code?: string;
  rates?: Record<string, number>;
}

/** Загрузить свежие курсы и положить в кэш на сегодня одним запросом. Падение — без исключения: остаёмся на том, что есть. */
async function fetchAndCache(db: Db, date: string): Promise<void> {
  let data: ErApiResponse;
  try {
    const res = await fetch(ER_API_URL, { signal: AbortSignal.timeout(10_000) });
    data = (await res.json()) as ErApiResponse;
  } catch {
    return;
  }
  if (data.result !== 'success' || data.base_code !== 'RUB' || !data.rates) return;

  const now = new Date();
  const rows = RATED_CURRENCIES.flatMap((currency) => {
    const perRub = data.rates?.[currency];
    if (typeof perRub !== 'number' || !(perRub > 0)) return [];
    return [{ from: currency, date, value: 1 / perRub, loadedAt: now }];
  });
  if (rows.length === 0) return;

  await db
    .insert(exchangeRates)
    .values(rows)
    .onConflictDoUpdate({
      target: [exchangeRates.from, exchangeRates.date],
      set: { value: sql`excluded.value`, loadedAt: now },
    });
}

/**
 * Эффективные курсы для конвертации: кэш за сегодня (UTC-день), поверх — override.
 * При недоступности источника без кэша валюта просто отсутствует в мапе.
 */
export async function resolveRates(db: Db, now = Date.now()): Promise<ResolvedRates> {
  const date = todayStr(now);
  let cached = await db.select().from(exchangeRates).where(eq(exchangeRates.date, date));
  const present = new Set(cached.map((r) => r.from));
  if (RATED_CURRENCIES.some((c) => !present.has(c))) {
    await fetchAndCache(db, date);
    cached = await db.select().from(exchangeRates).where(eq(exchangeRates.date, date));
  }

  const toRub = new Map<string, number>();
  for (const row of cached) toRub.set(row.from, row.value);
  const overrides = await db.select().from(exchangeRateOverrides);
  for (const o of overrides) toRub.set(o.from, o.value);

  return { date: cached.length > 0 || overrides.length > 0 ? date : null, toRub };
}

/**
 * Конвертация целых копеек/центов: каждая позиция округляется поэлементно
 * (Math.round), итоги — сумма округлённых. Нет курса (и кэша, и override) —
 * null: позиция исключается из итогов (правило этапа 6).
 */
export function convertMinor(
  amount: number,
  from: Currency,
  to: Currency,
  rates: ResolvedRates,
): number | null {
  if (from === to) return amount;
  const rateFrom = from === 'RUB' ? 1 : rates.toRub.get(from);
  const rateTo = to === 'RUB' ? 1 : rates.toRub.get(to);
  if (rateFrom === undefined || rateTo === undefined) return null;
  return Math.round((amount * rateFrom) / rateTo);
}
