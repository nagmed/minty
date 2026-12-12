import type { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  CURRENCIES,
  type Currency,
  type ExchangeRateEntry,
  type ExchangeRatesResponse,
} from '@minty/shared';
import { exchangeRateOverrides, exchangeRates } from '@minty/shared/schema';
import type { AppEnv } from '../../types';
import { parseBody } from '../../validation';
import { resolveRates, todayStr } from './service';

const RATED = new Set<string>(CURRENCIES.filter((c) => c !== 'RUB'));

const setRateBodySchema = z
  .object({
    value: z.number().positive().max(1_000_000_000),
  })
  .strict();

/**
 * Курсы валют: просмотр эффективных курсов + ручной override (этап 6).
 * Модель доступа открытая (мультипользовательность): курсы общие, без привязки к юзеру.
 */
export default function routes(app: Hono<AppEnv>) {
  app.get('/rates', async (c): Promise<Response> => {
    const db = c.get('db');
    const { date, toRub } = await resolveRates(db);
    const overrides = await db.select().from(exchangeRateOverrides);
    const cached = await db
      .select()
      .from(exchangeRates)
      .where(eq(exchangeRates.date, date ?? todayStr()));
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
    const response: ExchangeRatesResponse = { date, rates };
    return c.json(response);
  });

  /** Задать/заменить override пары «from → RUB»; перекрывает курс источника до DELETE. */
  app.put('/rates/:from', async (c): Promise<Response> => {
    const from = c.req.param('from');
    if (!RATED.has(from)) return c.json({ error: 'invalid_currency' }, 400);
    const body = await parseBody(c, setRateBodySchema);
    if (!body) return c.json({ error: 'invalid_body' }, 400);

    const row = await c
      .get('db')
      .insert(exchangeRateOverrides)
      .values({ from, value: body.value, setAt: new Date() })
      .onConflictDoUpdate({
        target: exchangeRateOverrides.from,
        set: { value: body.value, setAt: new Date() },
      })
      .returning()
      .get();

    const entry: ExchangeRateEntry = {
      from: from as Currency,
      to: 'RUB',
      value: row.value,
      date: todayStr(),
      source: 'override',
      loadedAt: row.setAt.toISOString(),
    };
    return c.json(entry);
  });

  /** Сбросить override — эффективным снова становится курс источника из кэша. */
  app.delete('/rates/:from', async (c): Promise<Response> => {
    const from = c.req.param('from');
    if (!RATED.has(from)) return c.json({ error: 'invalid_currency' }, 400);
    const deleted = await c
      .get('db')
      .delete(exchangeRateOverrides)
      .where(eq(exchangeRateOverrides.from, from))
      .returning({ id: exchangeRateOverrides.id });
    if (!deleted[0]) return c.json({ error: 'not_found' }, 404);
    return c.body(null, 204);
  });
}
