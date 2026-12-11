import { CURRENCIES, type Currency } from '@minty/shared';
import { prisma } from '../../db';

/**
 * Источник курсов — open.er-api.com (ExchangeRate-API, без ключа, дневные
 * обновления ~00:00 UTC). frankfurter.app НЕ подходит: с 2022 ECB не публикует
 * RUB, а frankfurter его исключил (проверено 2026-12-10). База — RUB.
 */
const ER_API_URL = 'https://open.er-api.com/v6/latest/RUB';

/** Валюты, для которых нужен курс к RUB. */
const RATED_CURRENCIES = CURRENCIES.filter((c) => c !== 'RUB');

export interface ResolvedRates {
  /** Календарная дата курсов (день сервера), YYYY-MM-DD; null — кэш пуст. */
  date: string | null;
  /** Курс «RUB за 1 единицу» по валютам; RUB в мапе нет — считается 1. */
  toRub: Map<string, number>;
}

/** Календарный день сервера, YYYY-MM-DD (локальное время хоста). */
function todayStr(now = Date.now()): string {
  const d = new Date(now);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

interface ErApiResponse {
  result?: string;
  base_code?: string;
  rates?: Record<string, number>;
}

/** Загрузить свежие курсы и положить в кэш на сегодня. Падение — без исключения: остаёмся на том, что есть. */
async function fetchAndCache(date: string): Promise<void> {
  let data: ErApiResponse;
  try {
    const res = await fetch(ER_API_URL, { signal: AbortSignal.timeout(10_000) });
    data = (await res.json()) as ErApiResponse;
  } catch {
    return;
  }
  if (data.result !== 'success' || data.base_code !== 'RUB' || !data.rates) return;
  const now = new Date();
  for (const currency of RATED_CURRENCIES) {
    const perRub = data.rates[currency];
    // API отдаёт «сколько валюты за 1 RUB» → инвертируем в «RUB за 1 валюту».
    if (typeof perRub !== 'number' || !(perRub > 0)) continue;
    const value = 1 / perRub;
    await prisma.exchangeRate.upsert({
      where: { from_date: { from: currency, date } },
      update: { value, loadedAt: now },
      create: { from: currency, date, value, loadedAt: now },
    });
  }
}

/**
 * Эффективные курсы для конвертации: кэш за сегодня (догружаем из источника,
 * если неполон — TTL кэша ровно сутки по календарному дню), поверх — override.
 * При недоступности источника без кэша валюта просто отсутствует в мапе.
 */
export async function resolveRates(now = Date.now()): Promise<ResolvedRates> {
  const date = todayStr(now);
  const cached = await prisma.exchangeRate.findMany({ where: { date } });
  const present = new Set(cached.map((r) => r.from));
  if (RATED_CURRENCIES.some((c) => !present.has(c))) {
    await fetchAndCache(date);
    cached.push(
      ...(await prisma.exchangeRate.findMany({ where: { date } })).filter((r) => !present.has(r.from)),
    );
  }

  const toRub = new Map<string, number>();
  for (const row of cached) toRub.set(row.from, row.value);
  const overrides = await prisma.exchangeRateOverride.findMany();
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
