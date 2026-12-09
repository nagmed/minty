import type { FastifyInstance } from 'fastify';
import type { User as PrismaUser } from '@prisma/client';
import { CURRENCIES, type UpdateMeRequest, type User } from '@minty/shared';
import { prisma } from '../db';
import { InitDataError, validateInitData, type TelegramInitUser } from './init-data';

declare module 'fastify' {
  interface FastifyRequest {
    /** Профиль текущего пользователя; заполняется auth-хуком для /api/*. */
    user: User;
  }
}

const INIT_DATA_HEADER = 'x-telegram-init-data';

function toSharedUser(u: PrismaUser): User {
  return {
    id: u.id,
    telegramId: u.telegramId.toString(),
    username: u.username,
    firstName: u.firstName,
    lastName: u.lastName,
    currency: u.currency as User['currency'],
    timezone: u.timezone,
  };
}

/**
 * Ядро авторизации: хук на все /api/* — валидирует initData из заголовка,
 * при первом запросе создаёт User (upsert по telegramId) и кладёт его в request.
 * Также монтирует /api/me (профиль и настройки).
 */
export async function registerAuth(app: FastifyInstance) {
  const botToken = process.env.BOT_TOKEN;
  if (!botToken) throw new Error('BOT_TOKEN не задан в окружении (server/.env)');

  app.decorateRequest('user');

  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return; // /health и прочее — без авторизации

    const header = req.headers[INIT_DATA_HEADER];
    const initData = Array.isArray(header) ? header[0] : header;
    if (!initData) {
      return reply.code(401).send({ error: 'unauthorized' });
    }

    let tgUser: TelegramInitUser;
    try {
      tgUser = validateInitData(initData, botToken);
    } catch (err) {
      if (!(err instanceof InitDataError)) throw err;
      return reply.code(401).send({ error: 'unauthorized' });
    }

    const dbUser = await prisma.user.upsert({
      where: { telegramId: BigInt(tgUser.id) },
      update: {},
      create: {
        telegramId: BigInt(tgUser.id),
        username: tgUser.username ?? null,
        firstName: tgUser.first_name,
        lastName: tgUser.last_name ?? null,
      },
    });
    req.user = toSharedUser(dbUser);
  });

  app.get('/api/me', async (req) => req.user);

  app.patch(
    '/api/me',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            currency: { type: 'string', enum: [...CURRENCIES] },
            timezone: { type: 'string', minLength: 1, maxLength: 64 },
          },
          additionalProperties: false,
          minProperties: 1,
        },
      },
    },
    async (req, reply) => {
      const { currency, timezone } = (req.body ?? {}) as UpdateMeRequest;

      if (timezone !== undefined) {
        try {
          new Intl.DateTimeFormat('ru-RU', { timeZone: timezone });
        } catch {
          return reply.code(400).send({ error: 'invalid_timezone' });
        }
      }

      const updated = await prisma.user.update({
        where: { id: req.user.id },
        data: {
          ...(currency !== undefined ? { currency } : {}),
          ...(timezone !== undefined ? { timezone } : {}),
        },
      });
      return toSharedUser(updated);
    },
  );
}
