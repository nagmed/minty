import type { Hono } from 'hono';
import { and, asc, eq, lt } from 'drizzle-orm';
import {
  SUBSCRIPTION_CATEGORIES,
  dayParts,
  monthlyEquivalent,
  monthShort,
  startOfToday,
  toDay,
  zonedDayStart,
  type Currency,
  type StatsPriceIncrease,
  type StatsResponse,
  type SubscriptionCategory,
  type SubscriptionPeriod,
} from '@minty/shared';
import { subscriptionCharges, subscriptions } from '@minty/shared/schema';
import type { AppEnv } from '../../types';
import { convertMinor, resolveRates } from '../exchange/service';

const CATEGORY_META = new Map<string, (typeof SUBSCRIPTION_CATEGORIES)[number]>(
  SUBSCRIPTION_CATEGORIES.map((c) => [c.id, c]),
);

/**
 * GET /api/stats?period=YYYY|all — агрегации по истории списаний.
 * Период по умолчанию — текущий год в часовом поясе пользователя.
 * Каждое списание конвертируется в валюту пользователя по курсу (этап 6):
 * позиции без курса исключаются из итогов.
 */
export default function routes(app: Hono<AppEnv>) {
  app.get('/', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const tz = user.timezone;
    const currency = user.currency;
    const period = c.req.query('period');

    let fromTs: number | null = null;
    let toTs: number | null = null;
    let periodLabel: string;
    if (period === undefined || period === '') {
      const { y } = dayParts(startOfToday(tz), tz);
      periodLabel = String(y);
      fromTs = zonedDayStart(y, 1, 1, tz);
      toTs = zonedDayStart(y + 1, 1, 1, tz);
    } else if (period === 'all') {
      periodLabel = 'all';
    } else if (/^\d{4}$/.test(period)) {
      const y = Number(period);
      periodLabel = period;
      fromTs = zonedDayStart(y, 1, 1, tz);
      toTs = zonedDayStart(y + 1, 1, 1, tz);
    } else {
      return c.json({ error: 'invalid_period' }, 400);
    }

    const rates = await resolveRates(db);
    const convert = (amount: number, from: Currency): number | null =>
      convertMinor(amount, from, currency, rates);

    // Вся история до конца периода одним запросом: и для агрегаций, и для поиска
    // предыдущего списания при подорожании (включая списание до начала периода).
    const rows = await db
      .select({ charge: subscriptionCharges, subscription: subscriptions })
      .from(subscriptionCharges)
      .innerJoin(subscriptions, eq(subscriptionCharges.subscriptionId, subscriptions.id))
      .where(
        and(
          eq(subscriptions.userId, user.id),
          ...(toTs !== null ? [lt(subscriptionCharges.chargedAt, new Date(toTs))] : []),
        ),
      )
      .orderBy(asc(subscriptionCharges.chargedAt), asc(subscriptionCharges.id));

    const prevByChargeId = new Map<number, (typeof rows)[number]['charge']>();
    const lastBySub = new Map<number, (typeof rows)[number]['charge']>();
    const periodRows: typeof rows = [];
    for (const row of rows) {
      const ch = row.charge;
      const prev = lastBySub.get(ch.subscriptionId);
      if (prev) prevByChargeId.set(ch.id, prev);
      lastBySub.set(ch.subscriptionId, ch);
      if (fromTs === null || ch.chargedAt.getTime() >= fromTs) periodRows.push(row);
    }

    const converted: { category: string; amount: number; ts: number }[] = [];
    for (const { charge: ch, subscription: sub } of periodRows) {
      const amount = convert(ch.amount, ch.currency as Currency);
      if (amount !== null) {
        converted.push({ category: sub.category, amount, ts: ch.chargedAt.getTime() });
      }
    }

    const byCategory = new Map<string, number>();
    for (const ch of converted) {
      byCategory.set(ch.category, (byCategory.get(ch.category) ?? 0) + ch.amount);
    }
    const total = converted.reduce((sum, ch) => sum + ch.amount, 0);
    const categories = [...byCategory.entries()]
      .map(([category, sum]) => {
        const meta = CATEGORY_META.get(category);
        return {
          category: category as SubscriptionCategory,
          label: meta?.label ?? category,
          icon: meta?.icon ?? '📦',
          total: sum,
          share: total > 0 ? sum / total : 0,
        };
      })
      .sort((a, b) => b.total - a.total);

    const byMonth = new Map<string, number>();
    for (const ch of converted) {
      const { y, m } = dayParts(ch.ts, tz);
      const key = `${y}-${String(m).padStart(2, '0')}`;
      byMonth.set(key, (byMonth.get(key) ?? 0) + ch.amount);
    }
    const months = [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, sum]) => ({
        month,
        label: monthShort(Number(month.slice(5))),
        total: sum,
      }));

    const subs = await db.select().from(subscriptions).where(eq(subscriptions.userId, user.id));
    let monthlySum = 0;
    for (const s of subs) {
      const conv = convert(monthlyEquivalent(s.amount, s.period as SubscriptionPeriod), s.currency as Currency);
      if (conv !== null) monthlySum += conv;
    }
    const yearlyTotal = monthlySum * 12;

    const increases: StatsPriceIncrease[] = [];
    for (const { charge: ch, subscription: sub } of periodRows) {
      if (!ch.priceIncreased) continue;
      const prev = prevByChargeId.get(ch.id);
      if (!prev) continue;
      const from = convert(prev.amount, prev.currency as Currency);
      const to = convert(ch.amount, ch.currency as Currency);
      if (from === null || to === null) continue;
      increases.push({
        subscriptionId: ch.subscriptionId,
        name: sub.name,
        category: sub.category as SubscriptionCategory,
        chargedAt: toDay(ch.chargedAt.getTime(), tz),
        from,
        to,
        diff: to - from,
      });
    }
    increases.sort((a, b) => a.chargedAt.localeCompare(b.chargedAt));

    const response: StatsResponse = {
      period: periodLabel,
      currency,
      total,
      categories,
      months,
      yearlyTotal,
      increasesCount: increases.length,
      increasesTotal: increases.reduce((sum, i) => sum + i.diff, 0),
      increases,
    };
    return c.json(response);
  });
}
