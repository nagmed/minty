import type { FastifyInstance } from 'fastify';
import type { ServerModule } from './types';
import subscriptions from './subscriptions/manifest';
import goals from './goals/manifest';
import gamification from './gamification/manifest';
import stats from './stats/manifest';
import exchange from './exchange/manifest';

// Реестр модулей: добавление модуля = одна строка здесь (контракт в AGENTS.md).
export const modules: ServerModule[] = [subscriptions, goals, gamification, stats, exchange];

export async function registerModules(app: FastifyInstance) {
  for (const m of modules) {
    await app.register(m.routes, { prefix: `/api/${m.id}` });
  }
}
