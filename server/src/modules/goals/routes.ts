import type { Hono } from 'hono';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  parseDay,
  toDay,
  zonedDayStart,
  type Currency,
  type Goal,
  type GoalDeposit,
  type GoalStatus,
} from '@minty/shared';
import { goalDeposits, goals, type Db, type GoalDepositRow, type GoalRow } from '@minty/shared/schema';
import type { AppEnv } from '../../types';
import { parseBody } from '../../validation';
import { awardXp } from '../gamification/service';

type GoalWithDeposits = GoalRow & { deposits: GoalDepositRow[] };

const goalShape = {
  name: z.string().min(1).max(64),
  icon: z.string().min(1).max(8),
  amount: z.number().int().min(1).max(1_000_000_000_000),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
};

const createGoalSchema = z
  .object({
    name: goalShape.name,
    amount: goalShape.amount,
    icon: goalShape.icon.optional(),
    deadline: goalShape.deadline.optional(),
  })
  .strict();

const patchGoalSchema = z
  .object({
    name: goalShape.name.optional(),
    icon: goalShape.icon.optional(),
    amount: goalShape.amount.optional(),
    deadline: goalShape.deadline.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0);
const depositBodySchema = z
  .object({
    amount: z.number().int().min(1).max(1_000_000_000_000),
  })
  .strict();

const DEPOSITS_WITH = { deposits: { orderBy: desc(goalDeposits.createdAt) } } as const;

function toShared(goal: GoalWithDeposits, timeZone: string): Goal {
  const saved = goal.deposits.reduce((sum, d) => sum + d.amount, 0);
  return {
    id: goal.id,
    name: goal.name,
    icon: goal.icon,
    amount: goal.amount,
    saved,
    currency: goal.currency as Currency,
    deadline: goal.deadline ? toDay(goal.deadline.getTime(), timeZone) : null,
    status: goal.status as GoalStatus,
    createdAt: goal.createdAt.toISOString(),
  };
}

function toSharedDeposit(deposit: GoalDepositRow): GoalDeposit {
  return {
    id: deposit.id,
    goalId: deposit.goalId,
    amount: deposit.amount,
    createdAt: deposit.createdAt.toISOString(),
  };
}

function findGoalWithDeposits(db: Db, id: number) {
  return db.query.goals.findFirst({
    where: eq(goals.id, id),
    with: DEPOSITS_WITH,
  });
}

/** Дедлайн → UTC-момент полуночи локального дня (паттерн дат из этапа 3); null — без срока. */
function deadlineToDate(deadline: string | null | undefined, timeZone: string): Date | null | undefined {
  if (deadline === undefined) return undefined;
  if (deadline === null) return null;
  const parsed = parseDay(deadline);
  return parsed ? new Date(zonedDayStart(parsed.y, parsed.m, parsed.d, timeZone)) : null;
}

export default function routes(app: Hono<AppEnv>) {
  app.get('/', async (c): Promise<Response> => {
    const user = c.get('user');
    const items = await c.get('db').query.goals.findMany({
      where: eq(goals.userId, user.id),
      orderBy: [asc(goals.status), asc(goals.createdAt)],
      with: DEPOSITS_WITH,
    });
    return c.json({ items: items.map((goal) => toShared(goal, user.timezone)) });
  });

  app.post('/', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const body = await parseBody(c, createGoalSchema);
    if (!body) return c.json({ error: 'invalid_body' }, 400);

    const deadline = deadlineToDate(body.deadline, user.timezone);
    if (deadline === null && body.deadline != null) return c.json({ error: 'invalid_date' }, 400);

    const created = await db
      .insert(goals)
      .values({
        userId: user.id,
        name: body.name.trim(),
        icon: body.icon?.trim() || '🎯',
        amount: body.amount,
        currency: user.currency,
        ...(deadline ? { deadline } : {}),
      })
      .returning()
      .get();
    return c.json(toShared({ ...created, deposits: [] }, user.timezone), 201);
  });

  app.get('/:id', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'not_found' }, 404);
    const goal = await db.query.goals.findFirst({
      where: and(eq(goals.id, id), eq(goals.userId, user.id)),
      with: DEPOSITS_WITH,
    });
    if (!goal) return c.json({ error: 'not_found' }, 404);
    return c.json({
      item: toShared(goal, user.timezone),
      deposits: goal.deposits.map(toSharedDeposit),
    });
  });

  app.patch('/:id', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'not_found' }, 404);
    const existing = await db
      .select({ id: goals.id })
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.userId, user.id)))
      .get();
    if (!existing) return c.json({ error: 'not_found' }, 404);

    const body = await parseBody(c, patchGoalSchema);
    if (!body) return c.json({ error: 'invalid_body' }, 400);

    const deadline = deadlineToDate(body.deadline, user.timezone);
    if (deadline === null && body.deadline != null) return c.json({ error: 'invalid_date' }, 400);

    await db
      .update(goals)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.icon !== undefined ? { icon: body.icon.trim() || '🎯' } : {}),
        ...(body.amount !== undefined ? { amount: body.amount } : {}),
        ...(deadline !== undefined ? { deadline } : {}),
        updatedAt: new Date(),
      })
      .where(eq(goals.id, existing.id));

    const updated = await findGoalWithDeposits(db, existing.id);
    return c.json(toShared(updated!, user.timezone));
  });

  app.delete('/:id', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'not_found' }, 404);
    const existing = await db
      .select({ id: goals.id })
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.userId, user.id)))
      .get();
    if (!existing) return c.json({ error: 'not_found' }, 404);
    await db.delete(goals).where(eq(goals.id, existing.id));
    return c.body(null, 204);
  });

  app.post('/:id/deposits', async (c): Promise<Response> => {
    const db = c.get('db');
    const user = c.get('user');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'not_found' }, 404);
    const goal = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.userId, user.id)))
      .get();
    if (!goal) return c.json({ error: 'not_found' }, 404);
    if (goal.status !== 'active') return c.json({ error: 'goal_closed' }, 400);

    const body = await parseBody(c, depositBodySchema);
    if (!body) return c.json({ error: 'invalid_body' }, 400);

    await db.insert(goalDeposits).values({ goalId: goal.id, amount: body.amount });
    await awardXp(db, user.id, 'goal_deposit');

    const agg = await db
      .select({ total: sql<number>`coalesce(sum(${goalDeposits.amount}), 0)` })
      .from(goalDeposits)
      .where(eq(goalDeposits.goalId, goal.id))
      .get();
    if ((agg?.total ?? 0) >= goal.amount) {
      const closed = await db
        .update(goals)
        .set({ status: 'closed', closedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(goals.id, goal.id), eq(goals.status, 'active')))
        .returning({ id: goals.id });
      if (closed.length === 1) await awardXp(db, user.id, 'goal_completed');
    }

    const updated = await findGoalWithDeposits(db, goal.id);
    return c.json({ item: toShared(updated!, user.timezone), xpAwarded: 25 });
  });
}
