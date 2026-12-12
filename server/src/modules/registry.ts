import { Hono } from 'hono';
import type { AppEnv } from '../types';
import type { ServerModule } from './types';
import subscriptions from './subscriptions/manifest';
import goals from './goals/manifest';
import gamification from './gamification/manifest';
import stats from './stats/manifest';
import exchange from './exchange/manifest';

// Реестр модулей: добавление модуля = одна строка здесь (контракт в AGENTS.md).
export const modules: ServerModule[] = [subscriptions, goals, gamification, stats, exchange];

export function registerModules(app: Hono<AppEnv>) {
  for (const m of modules) {
    const sub = new Hono<AppEnv>();
    m.routes(sub);
    app.route(`/api/${m.id}`, sub);
  }
}
