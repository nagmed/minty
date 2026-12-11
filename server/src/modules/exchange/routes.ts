import type { FastifyInstance } from 'fastify';
import {
  CURRENCIES,
  type Currency,
  type ExchangeRateEntry,
  type ExchangeRatesResponse,
  type SetExchangeRateRequest,
} from '@minty/shared';
import { prisma } from '../../db';
import { resolveRates } from './service';

const RATED = new Set<string>(CURRENCIES.filter((c) => c !== 'RUB'));

function todayStr(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

const setRateBodySchema = {
  type: 'object',
  properties: {
    value: { type: 'number', exclusiveMinimum: 0, maximum: 1_000_000_000 },
  },
  additionalProperties: false,
} as const;

/**
 * Курсы валют: просмотр эффективных курсов + ручной override (этап 6).
 * Модель доступа открытая (мультипользовательность): курсы общие, без привязки к юзеру.
 */
export default async function routes(app: FastifyInstance) {
  app.get('/rates', async (): Promise<ExchangeRatesResponse> => {
    const { date, toRub } = await resolveRates();
    const overrides = await prisma.exchangeRateOverride.findMany();
    const cached = await prisma.exchangeRate.findMany({
      where: { date: date ?? todayStr() },
    });
    const loadedAtByFrom = new Map(cached.map((r) => [r.from, r.loadedAt]));
    const overrideByFrom = new Map(overrides.map((o) => [o.from, o]));

    const rates: ExchangeRateEntry[] = [];
    for (const from of RATED) {
      const value = toRub.get(from);
      if (value === undefined) continue;
      const override = overrideByFrom.get(from);
      rates.push({
        from: from as Currency,
        to: 'RUB',
        value,
        date: date ?? todayStr(),
        source: override ? 'override' : 'er-api',
        loadedAt: (override?.setAt ?? loadedAtByFrom.get(from))?.toISOString() ?? new Date().toISOString(),
      });
    }
    rates.sort((a, b) => a.from.localeCompare(b.from));
    return { date, rates };
  });

  /** Задать/заменить override пары «from → RUB»; перекрывает курс источника до DELETE. */
  app.put('/rates/:from', { schema: { body: { ...setRateBodySchema, required: ['value'] } } },
    async (req, reply): Promise<ExchangeRateEntry | void> => {
      const { from } = req.params as { from: string };
      if (!RATED.has(from)) return reply.code(400).send({ error: 'invalid_currency' });
      const { value } = req.body as SetExchangeRateRequest;

      const row = await prisma.exchangeRateOverride.upsert({
        where: { from },
        update: { value, setAt: new Date() },
        create: { from, value },
      });
      const entry: ExchangeRateEntry = {
        from: from as Currency,
        to: 'RUB',
        value: row.value,
        date: todayStr(),
        source: 'override',
        loadedAt: row.setAt.toISOString(),
      };
      return reply.code(200).send(entry);
    },
  );

  /** Сбросить override — эффективным снова становится курс источника из кэша. */
  app.delete('/rates/:from', async (req, reply) => {
    const { from } = req.params as { from: string };
    if (!RATED.has(from)) return reply.code(400).send({ error: 'invalid_currency' });
    const existing = await prisma.exchangeRateOverride.findUnique({ where: { from } });
    if (!existing) return reply.code(404).send({ error: 'not_found' });
    await prisma.exchangeRateOverride.delete({ where: { from } });
    return reply.code(204).send();
  });
}
