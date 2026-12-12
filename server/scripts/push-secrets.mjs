// Загружает BOT_TOKEN и BOT_WEBHOOK_SECRET из server/.env в Cloudflare Worker.
// Использование: node server/scripts/push-secrets.mjs
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = readFileSync(join(root, '.env'), 'utf8');
const botToken = /BOT_TOKEN="?([^"\n]+)"?/.exec(env)?.[1];
const secret = /BOT_WEBHOOK_SECRET="?([^"\n]+)"?/.exec(env)?.[1];

if (!botToken) throw new Error('BOT_TOKEN не найден в server/.env');
if (!secret) {
  throw new Error(
    'BOT_WEBHOOK_SECRET не найден в server/.env — сгенерируйте (openssl rand -hex 32) и впишите в server/.env',
  );
}

const res = spawnSync('npx', ['wrangler', 'secret', 'bulk'], {
  cwd: join(root, '..'),
  input: JSON.stringify({ BOT_TOKEN: botToken, BOT_WEBHOOK_SECRET: secret }),
  encoding: 'utf8',
  stdio: ['pipe', 'inherit', 'inherit'],
});
if (res.status !== 0) process.exit(res.status ?? 1);
console.log('Секреты BOT_TOKEN и BOT_WEBHOOK_SECRET загружены в Worker minty.');
