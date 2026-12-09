import type { FastifyInstance } from 'fastify';
import type { GamificationProgress } from '@minty/shared';
import { getProgress } from './service';

export default async function routes(app: FastifyInstance) {
  /** Прогресс XP/уровня текущего пользователя — для чипа на дашборде. */
  app.get('/progress', async (req): Promise<GamificationProgress> => getProgress(req.user.id));
}
