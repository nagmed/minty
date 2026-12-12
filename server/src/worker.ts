import { createBot, runSchedulerTick } from '@minty/bot';
import { createDb } from '@minty/shared/schema';
import { buildApp } from './app';

const app = buildApp();

export default {
  fetch: app.fetch,

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runSchedulerTick(createDb(env.DB), createBot(env)));
  },
};
