import type { FastifyInstance } from 'fastify';
import type { Subscription as PrismaSubscription, SubscriptionCharge as PrismaCharge } from '@prisma/client';
import {
  CURRENCIES,
  SUBSCRIPTION_CATEGORY_IDS,
  SUBSCRIPTION_PERIODS,
  dayParts,
  monthlyEquivalent,
  monthPrepositional,
  nextChargeTs,
  parseDay,
  shiftMonths,
  startOfToday,
  toDay,
  weekday,
  zonedDayStart,
  type CalendarChargeEntry,
  type CreateSubscriptionRequest,
  type Currency,
  type SubscriptionsCalendarDay,
  type SubscriptionsCalendarResponse,
  type Subscription,
  type SubscriptionCategory,
  type SubscriptionCharge,
  type SubscriptionListResponse,
  type SubscriptionPeriod,
  type SubscriptionSummary,
  type UpcomingCharge,
} from '@minty/shared';
import { prisma } from '../../db';
import { awardXp } from '../gamification/service';
import { convertMinor, resolveRates } from '../exchange/service';

type SubscriptionWithCharges = PrismaSubscription & { charges: PrismaCharge[] };

const subscriptionBodySchema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 64 },
    category: { type: 'string', enum: [...SUBSCRIPTION_CATEGORY_IDS] },
    amount: { type: 'integer', minimum: 1, maximum: 1_000_000_000_000 },
    currency: { type: 'string', enum: [...CURRENCIES] },
    period: { type: 'string', enum: [...SUBSCRIPTION_PERIODS] },
    nextChargeAt: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
    remindDays: { type: 'integer', minimum: 0, maximum: 30 },
  },
  additionalProperties: false,
} as const;

function toShared(sub: SubscriptionWithCharges, timeZone: string): Subscription {
  const [last, prev] = sub.charges;
  return {
    id: sub.id,
    name: sub.name,
    category: sub.category as SubscriptionCategory,
    amount: sub.amount,
    currency: sub.currency as Currency,
    period: sub.period as SubscriptionPeriod,
    nextChargeAt: toDay(sub.nextChargeAt.getTime(), timeZone),
    remindDays: sub.remindDays,
    priceIncreased: last?.priceIncreased ?? false,
    previousAmount: prev ? prev.amount : null,
    createdAt: sub.createdAt.toISOString(),
  };
}

async function loadSubscriptions(userId: number, timeZone: string): Promise<Subscription[]> {
  const subs = await prisma.subscription.findMany({
    where: { userId },
    orderBy: { nextChargeAt: 'asc' },
    include: { charges: { orderBy: { chargedAt: 'desc' }, take: 2 } },
  });
  return subs.map((sub) => toShared(sub, timeZone));
}

/** Все вхождения списаний подписки в полуинтервале [fromTs, toTs). */
function occurrencesInRange(
  firstTs: number,
  period: SubscriptionPeriod,
  timeZone: string,
  fromTs: number,
  toTs: number,
): number[] {
  const out: number[] = [];
  let ts = firstTs;
  let guard = 0;
  while (ts < toTs && guard++ < 60) {
    if (ts >= fromTs) out.push(ts);
    ts = nextChargeTs(ts, period, timeZone);
  }
  return out;
}

async function buildSummary(
  userId: number,
  currency: Currency,
  timeZone: string,
  subs: SubscriptionWithCharges[],
): Promise<SubscriptionSummary> {
  const today = startOfToday(timeZone);
  const { y, m } = dayParts(today, timeZone);
  const monthStart = zonedDayStart(y, m, 1, timeZone);
  const nextMonth = shiftMonths(y, m, 1, 1);
  const monthEnd = zonedDayStart(nextMonth.y, nextMonth.m, 1, timeZone);

  const rates = await resolveRates();

  // «В месяц»: месячный эквивалент каждой подписки конвертируется и округляется
  // поэлементно; итог — сумма округлённых (позиции без курса пропускаются).
  let monthlyTotal = 0;
  for (const s of subs) {
    const conv = convertMinor(
      monthlyEquivalent(s.amount, s.period as SubscriptionPeriod),
      s.currency as Currency,
      currency,
      rates,
    );
    if (conv !== null) monthlyTotal += conv;
  }

  const monthCharges = await prisma.subscriptionCharge.findMany({
    where: {
      subscription: { userId },
      chargedAt: { gte: new Date(monthStart), lt: new Date(monthEnd) },
    },
  });
  let spentThisMonth = 0;
  for (const c of monthCharges) {
    const conv = convertMinor(c.amount, c.currency as Currency, currency, rates);
    if (conv !== null) spentThisMonth += conv;
  }

  let chargesLeft = 0;
  let leftThisMonth = 0;
  const upcoming: UpcomingCharge[] = [];
  for (const sub of subs) {
    const period = sub.period as SubscriptionPeriod;
    const inMonth = occurrencesInRange(sub.nextChargeAt.getTime(), period, timeZone, today, monthEnd);
    const perCharge = convertMinor(sub.amount, sub.currency as Currency, currency, rates);
    if (perCharge !== null) {
      chargesLeft += inMonth.length;
      leftThisMonth += inMonth.length * perCharge;
    }
    // Первая дата >= сегодня: либо внутри месяца, либо следующая за его концом.
    let first = inMonth[0];
    if (first === undefined) {
      let ts = sub.nextChargeAt.getTime();
      let guard = 0;
      while (ts < monthEnd && guard++ < 60) ts = nextChargeTs(ts, period, timeZone);
      if (ts >= today) first = ts;
    }
    if (first !== undefined) {
      upcoming.push({
        subscriptionId: sub.id,
        name: sub.name,
        category: sub.category as SubscriptionCategory,
        date: toDay(first, timeZone),
        amount: sub.amount,
        currency: sub.currency as Currency,
        period,
      });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));

  return {
    currency,
    monthlyTotal,
    yearlyTotal: monthlyTotal * 12,
    activeCount: subs.length,
    spentThisMonth,
    spentMonthName: monthPrepositional(m),
    chargesLeft,
    leftThisMonth,
    upcoming: upcoming.slice(0, 5),
  };
}

export default async function routes(app: FastifyInstance) {
  app.get('/', async (req): Promise<SubscriptionListResponse> => {
    const subs = await prisma.subscription.findMany({
      where: { userId: req.user.id },
      orderBy: { nextChargeAt: 'asc' },
      include: { charges: { orderBy: { chargedAt: 'desc' }, take: 2 } },
    });
    return {
      items: subs.map((sub) => toShared(sub, req.user.timezone)),
      summary: await buildSummary(req.user.id, req.user.currency, req.user.timezone, subs),
    };
  });

  app.post('/', { schema: { body: { ...subscriptionBodySchema, required: ['name', 'category', 'amount', 'currency', 'period', 'nextChargeAt'] } } },
    async (req, reply) => {
      const body = req.body as CreateSubscriptionRequest;
      const parsed = parseDay(body.nextChargeAt);
      if (!parsed) return reply.code(400).send({ error: 'invalid_date' });

      const created = await prisma.subscription.create({
        data: {
          userId: req.user.id,
          name: body.name,
          category: body.category,
          amount: body.amount,
          currency: body.currency,
          period: body.period,
          nextChargeAt: new Date(zonedDayStart(parsed.y, parsed.m, parsed.d, req.user.timezone)),
          remindDays: body.remindDays ?? 1,
        },
        include: { charges: { orderBy: { chargedAt: 'desc' }, take: 2 } },
      });
      await awardXp(req.user.id, 'subscription_added'); // +15 XP (docs/DESIGN.md)
      return reply.code(201).send(toShared(created, req.user.timezone));
    },
  );

  app.get('/summary', async (req): Promise<SubscriptionSummary> => {
    const subs = await prisma.subscription.findMany({
      where: { userId: req.user.id },
      include: { charges: { orderBy: { chargedAt: 'desc' }, take: 2 } },
    });
    return buildSummary(req.user.id, req.user.currency, req.user.timezone, subs);
  });

  app.get('/charges', async (req) => {
    const { limit } = req.query as { limit?: string };
    const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const charges = await prisma.subscriptionCharge.findMany({
      where: { subscription: { userId: req.user.id } },
      orderBy: { chargedAt: 'desc' },
      take,
      include: { subscription: true },
    });
    const items: SubscriptionCharge[] = charges.map((c) => ({
      id: c.id,
      subscriptionId: c.subscriptionId,
      subscriptionName: c.subscription.name,
      category: c.subscription.category as SubscriptionCategory,
      amount: c.amount,
      currency: c.currency as Currency,
      chargedAt: toDay(c.chargedAt.getTime(), req.user.timezone),
      priceIncreased: c.priceIncreased,
      createdAt: c.createdAt.toISOString(),
    }));
    return { items };
  });

  app.get('/calendar', async (req, reply): Promise<SubscriptionsCalendarResponse | void> => {
    const tz = req.user.timezone;
    const { month } = req.query as { month?: string };

    let y: number;
    let m: number;
    if (month !== undefined) {
      const match = /^(\d{4})-(\d{2})$/.exec(month);
      const pm = match ? Number(match[2]) : 0;
      if (!match || pm < 1 || pm > 12) return reply.code(400).send({ error: 'invalid_month' });
      y = Number(match[1]);
      m = pm;
    } else {
      const todayParts = dayParts(startOfToday(tz), tz);
      y = todayParts.y;
      m = todayParts.m;
    }

    const monthStart = zonedDayStart(y, m, 1, tz);
    const nextMonth = shiftMonths(y, m, 1, 1);
    const monthEnd = zonedDayStart(nextMonth.y, nextMonth.m, 1, tz);
    const today = startOfToday(tz);

    const subs = await prisma.subscription.findMany({
      where: { userId: req.user.id },
      include: { charges: { orderBy: { chargedAt: 'desc' }, take: 2 } },
    });

    const rates = await resolveRates();

    // История списаний месяца → «списано».
    const history = await prisma.subscriptionCharge.findMany({
      where: {
        subscription: { userId: req.user.id },
        chargedAt: { gte: new Date(monthStart), lt: new Date(monthEnd) },
      },
      include: { subscription: true },
      orderBy: { chargedAt: 'asc' },
    });

    const charges: CalendarChargeEntry[] = [];
    const spentKeys = new Set<string>();
    const converted = new Map<CalendarChargeEntry, number>();
    let spentTotal = 0;
    for (const c of history) {
      const day = toDay(c.chargedAt.getTime(), tz);
      spentKeys.add(`${c.subscriptionId}:${c.chargedAt.getTime()}`);
      const entry: CalendarChargeEntry = {
        date: day,
        subscriptionId: c.subscriptionId,
        name: c.subscription.name,
        category: c.subscription.category as SubscriptionCategory,
        amount: c.amount,
        currency: c.currency as Currency,
        period: c.subscription.period as SubscriptionPeriod,
        status: 'spent',
      };
      const conv = convertMinor(c.amount, c.currency as Currency, req.user.currency, rates);
      if (conv !== null) {
        spentTotal += conv;
        converted.set(entry, conv);
      }
      charges.push(entry);
    }

    // Запланированные вхождения месяца → «впереди» (прошедшие дни — только из истории).
    let upcomingTotal = 0;
    for (const sub of subs) {
      const period = sub.period as SubscriptionPeriod;
      const occurrences = occurrencesInRange(sub.nextChargeAt.getTime(), period, tz, today, monthEnd);
      for (const ts of occurrences) {
        if (spentKeys.has(`${sub.id}:${ts}`)) continue;
        const entry: CalendarChargeEntry = {
          date: toDay(ts, tz),
          subscriptionId: sub.id,
          name: sub.name,
          category: sub.category as SubscriptionCategory,
          amount: sub.amount,
          currency: sub.currency as Currency,
          period,
          status: 'upcoming',
        };
        const conv = convertMinor(sub.amount, sub.currency as Currency, req.user.currency, rates);
        if (conv !== null) {
          upcomingTotal += conv;
          converted.set(entry, conv);
        }
        charges.push(entry);
      }
    }

    const dayMap = new Map<string, SubscriptionsCalendarDay>();
    for (const c of charges) {
      const conv = converted.get(c);
      if (conv === undefined) continue;
      let entry = dayMap.get(c.date);
      if (!entry) {
        entry = { date: c.date, total: 0, spent: 0, upcoming: 0 };
        dayMap.set(c.date, entry);
      }
      entry.total += conv;
      if (c.status === 'spent') entry.spent += conv;
      else entry.upcoming += conv;
    }

    return {
      month: `${y}-${String(m).padStart(2, '0')}`,
      currency: req.user.currency,
      today: toDay(today, tz),
      firstWeekday: (weekday(monthStart, tz) + 6) % 7,
      spentTotal,
      upcomingTotal,
      days: [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
      charges,
    };
  });

  app.get('/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const sub = await prisma.subscription.findFirst({
      where: { id: Number(id), userId: req.user.id },
      include: { charges: { orderBy: { chargedAt: 'desc' }, take: 2 } },
    });
    if (!sub) return reply.code(404).send({ error: 'not_found' });
    return toShared(sub, req.user.timezone);
  });

  app.patch('/:id', { schema: { body: { ...subscriptionBodySchema, minProperties: 1 } } }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.subscription.findFirst({
      where: { id: Number(id), userId: req.user.id },
    });
    if (!existing) return reply.code(404).send({ error: 'not_found' });

    const body = req.body as Partial<CreateSubscriptionRequest>;
    let nextChargeAt: Date | undefined;
    if (body.nextChargeAt !== undefined) {
      const parsed = parseDay(body.nextChargeAt);
      if (!parsed) return reply.code(400).send({ error: 'invalid_date' });
      nextChargeAt = new Date(zonedDayStart(parsed.y, parsed.m, parsed.d, req.user.timezone));
    }

    const updated = await prisma.subscription.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.amount !== undefined ? { amount: body.amount } : {}),
        ...(body.currency !== undefined ? { currency: body.currency } : {}),
        ...(body.period !== undefined ? { period: body.period } : {}),
        ...(nextChargeAt !== undefined ? { nextChargeAt } : {}),
        ...(body.remindDays !== undefined ? { remindDays: body.remindDays } : {}),
        // Дата/период изменились — напоминание для старой даты больше не актуально.
        ...(nextChargeAt !== undefined ? { lastNotifiedAt: null } : {}),
      },
      include: { charges: { orderBy: { chargedAt: 'desc' }, take: 2 } },
    });
    return toShared(updated, req.user.timezone);
  });

  app.delete('/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.subscription.findFirst({
      where: { id: Number(id), userId: req.user.id },
    });
    if (!existing) return reply.code(404).send({ error: 'not_found' });
    await prisma.subscription.delete({ where: { id: existing.id } });
    await awardXp(req.user.id, 'subscription_cancelled'); // +30 XP (docs/DESIGN.md)
    return reply.code(204).send();
  });
}
