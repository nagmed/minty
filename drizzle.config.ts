import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './shared/src/schema.ts',
  out: './server/migrations',
});
