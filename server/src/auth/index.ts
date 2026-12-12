import type { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { CURRENCIES, type UpdateMeRequest, type User } from '@minty/shared';
import { users, type UserRow } from '@minty/shared/schema';
import { InitDataError, validateInitData, type TelegramInitUser } from './init-data';
import { parseBody } from '../validation';
import type { AppEnv } from '../types';

const INIT_DATA_HEADER = 'x-telegram-init-data';

function toSharedUser(u: UserRow): User {
  return {
    id: u.id,
    telegramId: String(u.telegramId),
    username: u.username,
    firstName: u.firstName,
    lastName: u.lastName,
    currency: u.currency as User['currency'],
    timezone: u.timezone,
  };
}

async function upsertUser(db: AppEnv['Variables']['db'], tgUser: TelegramInitUser): Promise<UserRow> {
  const inserted = await db
    .insert(users)
    .values({
      telegramId: tgUser.id,
      username: tgUser.username ?? null,
      firstName: tgUser.first_name,
      lastName: tgUser.last_name ?? null,
    })
    .onConflictDoNothing({ target: users.telegramId })
    .returning();
  if (inserted[0]) return inserted[0];

  const existing = await db.select().from(users).where(eq(users.telegramId, tgUser.id)).get();
  if (!existing) throw new Error('Не удалось создать или найти пользователя');
  return existing;
}

const updateMeSchema = z
  .object({
    currency: z.enum(CURRENCIES).optional(),
    timezone: z.string().min(1).max(64).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0);

/**
 * Ядро авторизации: middleware на все /api/* — валидирует initData из заголовка,
 * при первом запросе создаёт User и кладёт его в контекст.
 * Также монтирует /api/me (профиль и настройки).
 */
export function registerAuth(app: Hono<AppEnv>) {
  app.use('/api/*', async (c, next) => {
    const botToken = c.env.BOT_TOKEN;
    if (!botToken) throw new Error('BOT_TOKEN не задан в окружении Worker');

    const initData = c.req.header(INIT_DATA_HEADER);
    if (!initData) return c.json({ error: 'unauthorized' }, 401);

    let tgUser: TelegramInitUser;
    try {
      tgUser = await validateInitData(initData, botToken);
    } catch (err) {
      if (!(err instanceof InitDataError)) throw err;
      return c.json({ error: 'unauthorized' }, 401);
    }

    const dbUser = await upsertUser(c.get('db'), tgUser);
    c.set('user', toSharedUser(dbUser));
    await next();
  });

  app.get('/api/me', (c) => c.json(c.get('user')));

  app.patch('/api/me', async (c) => {
    const body = await parseBody(c, updateMeSchema);
    if (!body) return c.json({ error: 'invalid_body' }, 400);

    const { currency, timezone } = body as UpdateMeRequest;
    if (timezone !== undefined) {
      try {
        new Intl.DateTimeFormat('ru-RU', { timeZone: timezone });
      } catch {
        return c.json({ error: 'invalid_timezone' }, 400);
      }
    }

    const updated = await c
      .get('db')
      .update(users)
      .set({
        ...(currency !== undefined ? { currency } : {}),
        ...(timezone !== undefined ? { timezone } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, c.get('user').id))
      .returning()
      .get();
    return c.json(toSharedUser(updated));
  });
}
