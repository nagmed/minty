import type { FastifyInstance } from 'fastify';
import type { Goal as PrismaGoal, GoalDeposit as PrismaDeposit } from '@prisma/client';
import {
  parseDay,
  toDay,
  zonedDayStart,
  type AddGoalDepositRequest,
  type CreateGoalRequest,
  type Currency,
  type Goal,
  type GoalDeposit,
  type GoalDepositResponse,
  type GoalDetailResponse,
  type GoalListResponse,
  type GoalStatus,
  type UpdateGoalRequest,
} from '@minty/shared';
import { prisma } from '../../db';
import { awardXp } from '../gamification/service';

type GoalWithDeposits = PrismaGoal & { deposits: PrismaDeposit[] };

const GOAL_DEPOSITS_INCLUDE = { deposits: { orderBy: { createdAt: 'desc' as const } } };

const goalBodySchema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 64 },
    icon: { type: 'string', minLength: 1, maxLength: 8 },
    amount: { type: 'integer', minimum: 1, maximum: 1_000_000_000_000 },
    deadline: { type: ['string', 'null'], pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
  },
  additionalProperties: false,
} as const;

const depositBodySchema = {
  type: 'object',
  properties: {
    amount: { type: 'integer', minimum: 1, maximum: 1_000_000_000_000 },
  },
  additionalProperties: false,
  required: ['amount'],
} as const;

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

function toSharedDeposit(deposit: PrismaDeposit): GoalDeposit {
  return {
    id: deposit.id,
    goalId: deposit.goalId,
    amount: deposit.amount,
    createdAt: deposit.createdAt.toISOString(),
  };
}

/** Дедлайн → UTC-момент полуночи локального дня (паттерн дат из этапа 3); null — без срока. */
function deadlineToDate(deadline: string | null | undefined, timeZone: string): Date | null | undefined {
  if (deadline === undefined) return undefined; // не меняли
  if (deadline === null) return null; // сняли дедлайн
  const parsed = parseDay(deadline);
  return parsed ? new Date(zonedDayStart(parsed.y, parsed.m, parsed.d, timeZone)) : null;
}

export default async function routes(app: FastifyInstance) {
  app.get('/', async (req): Promise<GoalListResponse> => {
    // 'active' < 'closed' по алфавиту — активные первыми (по дате создания), затем закрытые.
    const goals = await prisma.goal.findMany({
      where: { userId: req.user.id },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      include: GOAL_DEPOSITS_INCLUDE,
    });
    return { items: goals.map((goal) => toShared(goal, req.user.timezone)) };
  });

  app.post('/', { schema: { body: { ...goalBodySchema, required: ['name', 'amount'] } } },
    async (req, reply) => {
      const body = req.body as CreateGoalRequest;
      const deadline = deadlineToDate(body.deadline, req.user.timezone);
      if (deadline === null && body.deadline != null) return reply.code(400).send({ error: 'invalid_date' });

      const created = await prisma.goal.create({
        data: {
          userId: req.user.id,
          name: body.name.trim(),
          icon: body.icon?.trim() || '🎯',
          amount: body.amount,
          currency: req.user.currency,
          ...(deadline ? { deadline } : {}),
        },
        include: GOAL_DEPOSITS_INCLUDE,
      });
      return reply.code(201).send(toShared(created, req.user.timezone));
    },
  );

  app.get('/:id', async (req, reply): Promise<GoalDetailResponse | void> => {
    const { id } = req.params as { id: string };
    const goal = await prisma.goal.findFirst({
      where: { id: Number(id), userId: req.user.id },
      include: GOAL_DEPOSITS_INCLUDE,
    });
    if (!goal) return reply.code(404).send({ error: 'not_found' });
    return {
      item: toShared(goal, req.user.timezone),
      deposits: goal.deposits.map(toSharedDeposit),
    };
  });

  app.patch('/:id', { schema: { body: { ...goalBodySchema, minProperties: 1 } } }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.goal.findFirst({
      where: { id: Number(id), userId: req.user.id },
    });
    if (!existing) return reply.code(404).send({ error: 'not_found' });

    const body = req.body as UpdateGoalRequest;
    const deadline = deadlineToDate(body.deadline, req.user.timezone);
    if (deadline === null && body.deadline != null) return reply.code(400).send({ error: 'invalid_date' });

    const updated = await prisma.goal.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.icon !== undefined ? { icon: body.icon.trim() || '🎯' } : {}),
        ...(body.amount !== undefined ? { amount: body.amount } : {}),
        ...(deadline !== undefined ? { deadline } : {}),
      },
      include: GOAL_DEPOSITS_INCLUDE,
    });
    return toShared(updated, req.user.timezone);
  });

  app.delete('/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.goal.findFirst({
      where: { id: Number(id), userId: req.user.id },
    });
    if (!existing) return reply.code(404).send({ error: 'not_found' });
    await prisma.goal.delete({ where: { id: existing.id } });
    return reply.code(204).send();
  });

  app.post('/:id/deposits', { schema: { body: depositBodySchema } }, async (req, reply): Promise<GoalDepositResponse | void> => {
    const { id } = req.params as { id: string };
    const goal = await prisma.goal.findFirst({
      where: { id: Number(id), userId: req.user.id },
    });
    if (!goal) return reply.code(404).send({ error: 'not_found' });
    if (goal.status !== 'active') return reply.code(400).send({ error: 'goal_closed' });

    const { amount } = req.body as AddGoalDepositRequest;
    await prisma.goalDeposit.create({ data: { goalId: goal.id, amount } });
    await awardXp(req.user.id, 'goal_deposit');

    // Цель закрывается при достижении 100% (сумма пополнений >= цели).
    const agg = await prisma.goalDeposit.aggregate({
      where: { goalId: goal.id },
      _sum: { amount: true },
    });
    if ((agg._sum.amount ?? 0) >= goal.amount) {
      // updateMany со статусом — страж от двойного начисления при гонке пополнений.
      const closed = await prisma.goal.updateMany({
        where: { id: goal.id, status: 'active' },
        data: { status: 'closed', closedAt: new Date() },
      });
      if (closed.count === 1) await awardXp(req.user.id, 'goal_completed');
    }

    const updated = await prisma.goal.findFirstOrThrow({
      where: { id: goal.id },
      include: GOAL_DEPOSITS_INCLUDE,
    });
    return { item: toShared(updated, req.user.timezone), xpAwarded: 25 };
  });
}
