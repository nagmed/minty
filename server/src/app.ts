import { Hono } from 'hono';
import type { Update } from 'grammy/types';
import type { HealthResponse } from '@minty/shared';
import { createDb } from '@minty/shared/schema';
import { getBot } from '@minty/bot';
import { registerAuth } from './auth';
import { registerModules } from './modules/registry';
import type { AppEnv } from './types';

export function buildApp() {
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    c.set('db', createDb(c.env.DB));
    await next();
  });

  app.get('/health', (c) => c.json<HealthResponse>({ status: 'ok', uptime: 0 }));

  registerAuth(app); // auth-middleware на /api/* + /api/me — до модулей
  registerModules(app);

  app.post('/bot/webhook', async (c) => {
    const secret = c.env.BOT_WEBHOOK_SECRET;
    if (secret && c.req.header('x-telegram-bot-api-secret-token') !== secret) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    let update: Update;
    try {
      update = await c.req.json<Update>();
    } catch {
      return c.json({ error: 'invalid_update' }, 400);
    }
    const bot = await getBot(c.env);
    await bot.handleUpdate(update);
    return c.json({ ok: true });
  });

  app.onError((err, c) => {
    console.error('Ошибка Worker:', err);
    return c.json({ error: 'internal_error' }, 500);
  });

  return app;
}
