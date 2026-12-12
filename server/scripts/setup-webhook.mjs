// Регистрирует webhook бота в Telegram на адрес Worker (секреты читает из server/.env).
// Использование: node server/scripts/setup-webhook.mjs [https://minty.<subdomain>.workers.dev]
// Если URL не передан аргументом — берётся WEBAPP_URL из server/.env.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = readFileSync(join(root, '.env'), 'utf8');
const botToken = /BOT_TOKEN="?([^"\n]+)"?/.exec(env)?.[1];
const secret = /BOT_WEBHOOK_SECRET="?([^"\n]+)"?/.exec(env)?.[1];
const envUrl = /WEBAPP_URL="?([^"\n]+)"?/.exec(env)?.[1];

const baseUrl = (process.argv[2] || envUrl || '').replace(/\/+$/, '');
if (!botToken) throw new Error('BOT_TOKEN не найден в server/.env');
if (!secret) throw new Error('BOT_WEBHOOK_SECRET не найден в server/.env (сгенерируйте: openssl rand -hex 32)');
if (!baseUrl.startsWith('https://')) {
  throw new Error('Укажите HTTPS-адрес Worker аргументом: node server/scripts/setup-webhook.mjs https://…');
}

const url = `${baseUrl}/bot/webhook`;
const api = `https://api.telegram.org/bot${botToken}`;
const res = await fetch(`${api}/setWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ url, secret_token: secret }),
});
const data = await res.json();
if (!data.ok) throw new Error(`setWebhook failed: ${JSON.stringify(data)}`);

console.log(`Webhook установлен: ${url}`);
const info = await (await fetch(`${api}/getWebhookInfo`)).json();
console.log(
  JSON.stringify(
    {
      url: info.result?.url,
      pending_update_count: info.result?.pending_update_count,
      last_error_message: info.result?.last_error_message ?? null,
    },
    null,
    2,
  ),
);
