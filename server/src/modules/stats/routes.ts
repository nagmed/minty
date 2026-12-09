import type { FastifyInstance } from 'fastify';
import {
  SUBSCRIPTION_CATEGORIES,
  dayParts,
  monthlyEquivalent,
  monthShort,
  startOfToday,
  toDay,
  zonedDayStart,
  type StatsPriceIncrease,
  type StatsResponse,
  type SubscriptionCategory,
  type SubscriptionPeriod,
} from '@minty/shared';
import { prisma } from '../../db';

const CATEGORY_META = new Map<string, (typeof SUBSCRIPTION_CATEGORIES)[number]>(
  SUBSCRIPTION_CATEGORIES.map((c) => [c.id, c]),
);

/**
 * GET /api/stats?period=YYYY|all — агрегации по истории списаний.
 * Период по умолчанию — текущий год в часовом поясе пользователя.
 * Сводки только в валюте пользователя, без конвертации (этап 6).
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

    // Сводки — только в валюте пользователя.
    const inCurrency = charges.filter((c) => c.currency === currency);

    const byCategory = new Map<string, number>();
    for (const c of inCurrency) {
      byCategory.set(c.subscription.category, (byCategory.get(c.subscription.category) ?? 0) + c.amount);
    }
    const total = inCurrency.reduce((sum, c) => sum + c.amount, 0);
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
    for (const c of inCurrency) {
      const { y, m } = dayParts(c.chargedAt.getTime(), tz);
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
    const yearlyTotal = Math.round(
      subs
        .filter((s) => s.currency === currency)
        .reduce((sum, s) => sum + monthlyEquivalent(s.amount, s.period as SubscriptionPeriod), 0) * 12,
    );

    // Подорожания: флаги priceIncreased в периоде + предыдущее списание для «было → стало».
    const increases: StatsPriceIncrease[] = [];
    for (const c of inCurrency) {
      if (!c.priceIncreased) continue;
      const prev = await prisma.subscriptionCharge.findFirst({
        where: { subscriptionId: c.subscriptionId, chargedAt: { lt: c.chargedAt } },
        orderBy: { chargedAt: 'desc' },
      });
      if (!prev) continue;
      increases.push({
        subscriptionId: c.subscriptionId,
        name: c.subscription.name,
        category: c.subscription.category as SubscriptionCategory,
        chargedAt: toDay(c.chargedAt.getTime(), tz),
        from: prev.amount,
        to: c.amount,
        diff: c.amount - prev.amount,
      });
    }
    increases.sort((a, b) => b.chargedAt.localeCompare(a.chargedAt));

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
