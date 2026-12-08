import Fastify from 'fastify';
import type { HealthResponse } from '@minty/shared';
import { registerModules } from './modules/registry';

export async function buildApp() {
  const app = Fastify({ logger: true });

  app.get('/health', async (): Promise<HealthResponse> => ({
    status: 'ok',
    uptime: process.uptime(),
  }));

  await registerModules(app);

  return app;
}
