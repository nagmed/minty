import type { FastifyInstance } from 'fastify';

// Этап 5: агрегации по категориям и месяцам.
export default async function routes(app: FastifyInstance) {
  app.get('/', async () => ({ items: [] }));
}
