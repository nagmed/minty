import type { FastifyInstance } from 'fastify';

export interface ServerModule {
  id: string;
  name: string;
  routes: (app: FastifyInstance) => Promise<void>;
}
