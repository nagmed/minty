import type { Hono } from 'hono';
import type { GamificationProgress } from '@minty/shared';
import type { AppEnv } from '../../types';
import { getProgress } from './service';

export default function routes(app: Hono<AppEnv>) {
  /** Прогресс XP/уровня текущего пользователя — для чипа на дашборде. */
  app.get('/progress', async (c): Promise<Response> => {
    const progress: GamificationProgress = await getProgress(c.get('db'), c.get('user').id);
    return c.json(progress);
  });
}
