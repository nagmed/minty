import type { FastifyInstance } from 'fastify';

// Этап 3: CRUD подписок, история списаний, детектор подорожаний.
export default async function routes(app: FastifyInstance) {
  app.get('/', async () => ({ items: [] }));
}
