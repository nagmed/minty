import type { FastifyInstance } from 'fastify';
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
import { prisma } from '../../db';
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
export default async function routes(app: FastifyInstance) {
  app.get('/', async (req, reply): Promise<StatsResponse | void> => {
    const tz = req.user.timezone;
    const currency = req.user.currency;
    const { period } = req.query as { period?: string };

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
      return reply.code(400).send({ error: 'invalid_period' });
    }

    const rates = await resolveRates();
    const convert = (amount: number, from: Currency): number | null =>
      convertMinor(amount, from, currency, rates);

    const charges = await prisma.subscriptionCharge.findMany({
      where: {
        subscription: { userId: req.user.id },
        ...(fromTs !== null && toTs !== null
          ? { chargedAt: { gte: new Date(fromTs), lt: new Date(toTs) } }
          : {}),
      },
      include: { subscription: true },
      orderBy: { chargedAt: 'asc' },
    });

    // Сводки в валюте пользователя: конвертация поэлементно, итоги — суммы округлённых.
    const converted: { category: string; amount: number; ts: number }[] = [];
    for (const c of charges) {
      const amount = convert(c.amount, c.currency as Currency);
      if (amount !== null) {
        converted.push({ category: c.subscription.category, amount, ts: c.chargedAt.getTime() });
      }
    }

    const byCategory = new Map<string, number>();
    for (const c of converted) {
      byCategory.set(c.category, (byCategory.get(c.category) ?? 0) + c.amount);
    }
    const total = converted.reduce((sum, c) => sum + c.amount, 0);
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

    // Месяцы — в дневной сетке tz (chargedAt = полуночный момент локального дня).
    const byMonth = new Map<string, number>();
    for (const c of converted) {
      const { y, m } = dayParts(c.ts, tz);
      const key = `${y}-${String(m).padStart(2, '0')}`;
      byMonth.set(key, (byMonth.get(key) ?? 0) + c.amount);
    }
    const months = [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, sum]) => ({
        month,
        label: monthShort(Number(month.slice(5))),
        total: sum,
      }));

    // Инсайт «N в год» — нормализация периодов активных подписок (как yearlyTotal на дашборде).
    const subs = await prisma.subscription.findMany({ where: { userId: req.user.id } });
    let monthlySum = 0;
    for (const s of subs) {
      const conv = convert(monthlyEquivalent(s.amount, s.period as SubscriptionPeriod), s.currency as Currency);
      if (conv !== null) monthlySum += conv;
    }
    const yearlyTotal = monthlySum * 12;

    // Подорожания: флаги priceIncreased в периоде + предыдущее списание для «было → стало».
    const increases: StatsPriceIncrease[] = [];
    for (const c of charges) {
      if (!c.priceIncreased) continue;
      const prev = await prisma.subscriptionCharge.findFirst({
        where: { subscriptionId: c.subscriptionId, chargedAt: { lt: c.chargedAt } },
        orderBy: { chargedAt: 'desc' },
      });
      if (!prev) continue;
      const from = convert(prev.amount, prev.currency as Currency);
      const to = convert(c.amount, c.currency as Currency);
      if (from === null || to === null) continue;
      increases.push({
        subscriptionId: c.subscriptionId,
        name: c.subscription.name,
        category: c.subscription.category as SubscriptionCategory,
        chargedAt: toDay(c.chargedAt.getTime(), tz),
        from,
        to,
        diff: to - from,
      });
    }
    increases.sort((a, b) => a.chargedAt.localeCompare(b.chargedAt));

    return {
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
  });
}
