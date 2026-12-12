import type { Hono } from 'hono';
import { and, asc, desc, eq, gte, lt } from 'drizzle-orm';
import { z } from 'zod';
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
import {
  subscriptionCharges,
  subscriptions,
  type Db,
  type SubscriptionChargeRow,
  type SubscriptionRow,
} from '@minty/shared/schema';
import type { AppEnv } from '../../types';
import { parseBody } from '../../validation';
import { awardXp } from '../gamification/service';
import { convertMinor, resolveRates } from '../exchange/service';

type SubscriptionWithCharges = SubscriptionRow & { charges: SubscriptionChargeRow[] };

const subscriptionShape = {
  name: z.string().min(1).max(64),
  category: z.enum(SUBSCRIPTION_CATEGORY_IDS as [SubscriptionCategory, ...SubscriptionCategory[]]),
  amount: z.number().int().min(1).max(1_000_000_000_000),
  currency: z.enum(CURRENCIES),
  period: z.enum(SUBSCRIPTION_PERIODS),
  nextChargeAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  remindDays: z.number().int().min(0).max(30),
};

const createSubscriptionSchema = z
  .object({
    name: subscriptionShape.name,
    category: subscriptionShape.category,
    amount: subscriptionShape.amount,
    currency: subscriptionShape.currency,
    period: subscriptionShape.period,
    nextChargeAt: subscriptionShape.nextChargeAt,
    remindDays: subscriptionShape.remindDays.optional(),
  })
  .strict();

const patchSubscriptionSchema = z
  .object({
    name: subscriptionShape.name.optional(),
    category: subscriptionShape.category.optional(),
    amount: subscriptionShape.amount.optional(),
    currency: subscriptionShape.currency.optional(),
    period: subscriptionShape.period.optional(),
    nextChargeAt: subscriptionShape.nextChargeAt.optional(),
    remindDays: subscriptionShape.remindDays.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0);

const CHARGES_WITH = { charges: { orderBy: desc(subscriptionCharges.chargedAt), limit: 2 } } as const;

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

async function loadSubscriptions(db: Db, userId: number): Promise<SubscriptionWithCharges[]> {
  return db.query.subscriptions.findMany({
    where: eq(subscriptions.userId, userId),
    orderBy: asc(subscriptions.nextChargeAt),
    with: CHARGES_WITH,
  });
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
  db: Db,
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

  const rates = await resolveRates(db);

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

  const monthCharges = await db
    .select({ amount: subscriptionCharges.amount, currency: subscriptionCharges.currency })
    .from(subscriptionCharges)
    .innerJoin(subscriptions, eq(subscriptionCharges.subscriptionId, subscriptions.id))
    .where(
      and(
        eq(subscriptions.userId, userId),
        gte(subscriptionCharges.chargedAt, new Date(monthStart)),
        lt(subscriptionCharges.chargedAt, new Date(monthEnd)),
      ),
    );
  let spentThisMonth = 0;
  for (const ch of monthCharges) {
    const conv = convertMinor(ch.amount, ch.currency as Currency, currency, rates);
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

export default function routes(app: Hono<AppEnv>) {
  app.get('/', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const subs = await loadSubscriptions(db, user.id);
    const response: SubscriptionListResponse = {
      items: subs.map((sub) => toShared(sub, user.timezone)),
      summary: await buildSummary(db, user.id, user.currency, user.timezone, subs),
    };
    return c.json(response);
  });

  app.post('/', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const body = await parseBody(c, createSubscriptionSchema);
    if (!body) return c.json({ error: 'invalid_body' }, 400);

    const parsed = parseDay(body.nextChargeAt);
    if (!parsed) return c.json({ error: 'invalid_date' }, 400);

    const created = await db
      .insert(subscriptions)
      .values({
        userId: user.id,
        name: body.name,
        category: body.category,
        amount: body.amount,
        currency: body.currency,
        period: body.period,
        nextChargeAt: new Date(zonedDayStart(parsed.y, parsed.m, parsed.d, user.timezone)),
        remindDays: body.remindDays ?? 1,
      })
      .returning()
      .get();
    await awardXp(db, user.id, 'subscription_added'); // +15 XP (docs/DESIGN.md)
    return c.json(toShared({ ...created, charges: [] }, user.timezone), 201);
  });

  app.get('/summary', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const subs = await loadSubscriptions(db, user.id);
    return c.json(await buildSummary(db, user.id, user.currency, user.timezone, subs));
  });

  app.get('/charges', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const take = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 100);
    const rows = await db
      .select({ charge: subscriptionCharges, subscription: subscriptions })
      .from(subscriptionCharges)
      .innerJoin(subscriptions, eq(subscriptionCharges.subscriptionId, subscriptions.id))
      .where(eq(subscriptions.userId, user.id))
      .orderBy(desc(subscriptionCharges.chargedAt))
      .limit(take);
    const items: SubscriptionCharge[] = rows.map(({ charge: ch, subscription: sub }) => ({
      id: ch.id,
      subscriptionId: ch.subscriptionId,
      subscriptionName: sub.name,
      category: sub.category as SubscriptionCategory,
      amount: ch.amount,
      currency: ch.currency as Currency,
      chargedAt: toDay(ch.chargedAt.getTime(), user.timezone),
      priceIncreased: ch.priceIncreased,
      createdAt: ch.createdAt.toISOString(),
    }));
    return c.json({ items });
  });

  app.get('/calendar', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const tz = user.timezone;
    const month = c.req.query('month');

    let y: number;
    let m: number;
    if (month !== undefined) {
      const match = /^(\d{4})-(\d{2})$/.exec(month);
      const pm = match ? Number(match[2]) : 0;
      if (!match || pm < 1 || pm > 12) return c.json({ error: 'invalid_month' }, 400);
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

    const subs = await loadSubscriptions(db, user.id);
    const rates = await resolveRates(db);

    const history = await db
      .select({ charge: subscriptionCharges, subscription: subscriptions })
      .from(subscriptionCharges)
      .innerJoin(subscriptions, eq(subscriptionCharges.subscriptionId, subscriptions.id))
      .where(
        and(
          eq(subscriptions.userId, user.id),
          gte(subscriptionCharges.chargedAt, new Date(monthStart)),
          lt(subscriptionCharges.chargedAt, new Date(monthEnd)),
        ),
      )
      .orderBy(asc(subscriptionCharges.chargedAt));

    const charges: CalendarChargeEntry[] = [];
    const spentKeys = new Set<string>();
    const converted = new Map<CalendarChargeEntry, number>();
    let spentTotal = 0;
    for (const { charge: ch, subscription: sub } of history) {
      const day = toDay(ch.chargedAt.getTime(), tz);
      spentKeys.add(`${ch.subscriptionId}:${ch.chargedAt.getTime()}`);
      const entry: CalendarChargeEntry = {
        date: day,
        subscriptionId: ch.subscriptionId,
        name: sub.name,
        category: sub.category as SubscriptionCategory,
        amount: ch.amount,
        currency: ch.currency as Currency,
        period: sub.period as SubscriptionPeriod,
        status: 'spent',
      };
      const conv = convertMinor(ch.amount, ch.currency as Currency, user.currency, rates);
      if (conv !== null) {
        spentTotal += conv;
        converted.set(entry, conv);
      }
      charges.push(entry);
    }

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
        const conv = convertMinor(sub.amount, sub.currency as Currency, user.currency, rates);
        if (conv !== null) {
          upcomingTotal += conv;
          converted.set(entry, conv);
        }
        charges.push(entry);
      }
    }

    const dayMap = new Map<string, SubscriptionsCalendarDay>();
    for (const ch of charges) {
      const conv = converted.get(ch);
      if (conv === undefined) continue;
      let entry = dayMap.get(ch.date);
      if (!entry) {
        entry = { date: ch.date, total: 0, spent: 0, upcoming: 0 };
        dayMap.set(ch.date, entry);
      }
      entry.total += conv;
      if (ch.status === 'spent') entry.spent += conv;
      else entry.upcoming += conv;
    }

    const response: SubscriptionsCalendarResponse = {
      month: `${y}-${String(m).padStart(2, '0')}`,
      currency: user.currency,
      today: toDay(today, tz),
      firstWeekday: (weekday(monthStart, tz) + 6) % 7,
      spentTotal,
      upcomingTotal,
      days: [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
      charges,
    };
    return c.json(response);
  });

  app.get('/:id', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'not_found' }, 404);
    const sub = await db.query.subscriptions.findFirst({
      where: and(eq(subscriptions.id, id), eq(subscriptions.userId, user.id)),
      with: CHARGES_WITH,
    });
    if (!sub) return c.json({ error: 'not_found' }, 404);
    return c.json(toShared(sub, user.timezone));
  });

  app.patch('/:id', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'not_found' }, 404);
    const existing = await db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, user.id)))
      .get();
    if (!existing) return c.json({ error: 'not_found' }, 404);

    const body = await parseBody(c, patchSubscriptionSchema);
    if (!body) return c.json({ error: 'invalid_body' }, 400);

    let nextChargeAt: Date | undefined;
    if (body.nextChargeAt !== undefined) {
      const parsed = parseDay(body.nextChargeAt);
      if (!parsed) return c.json({ error: 'invalid_date' }, 400);
      nextChargeAt = new Date(zonedDayStart(parsed.y, parsed.m, parsed.d, user.timezone));
    }

    await db
      .update(subscriptions)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.amount !== undefined ? { amount: body.amount } : {}),
        ...(body.currency !== undefined ? { currency: body.currency } : {}),
        ...(body.period !== undefined ? { period: body.period } : {}),
        ...(nextChargeAt !== undefined ? { nextChargeAt, lastNotifiedAt: null } : {}),
        ...(body.remindDays !== undefined ? { remindDays: body.remindDays } : {}),
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, existing.id));

    const updated = await db.query.subscriptions.findFirst({
      where: eq(subscriptions.id, existing.id),
      with: CHARGES_WITH,
    });
    return c.json(toShared(updated!, user.timezone));
  });

  app.delete('/:id', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'not_found' }, 404);
    const existing = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, user.id)))
      .get();
    if (!existing) return c.json({ error: 'not_found' }, 404);
    await db.delete(subscriptions).where(eq(subscriptions.id, existing.id));
    await awardXp(db, user.id, 'subscription_cancelled'); // +30 XP (docs/DESIGN.md)
    return c.body(null, 204);
  });
}
