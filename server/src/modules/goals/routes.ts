import type { FastifyInstance } from 'fastify';

// Этап 4: CRUD целей и пополнения.
export default async function routes(app: FastifyInstance) {
  app.get('/', async () => ({ items: [] }));
}
