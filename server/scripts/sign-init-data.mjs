// Подписывает тестовый initData для curl-проверок (как в Telegram: HMAC-SHA256).
// Использование: node scripts/sign-init-data.mjs <telegramId> [username] [--raw]
// По умолчанию — query-string (значения URL-encoded, как уходит в заголовке).
// --raw — без кодирования значений: для ?tgWebAppData=<encodeURIComponent(raw)>.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = readFileSync(join(root, '.env'), 'utf8');
const botToken = /BOT_TOKEN="?([^"\n]+)"?/.exec(env)?.[1];
if (!botToken) throw new Error('BOT_TOKEN не найден в server/.env');

const [, , telegramId = '424242', username = 'tester', ...flags] = process.argv;
const raw = flags.includes('--raw');

const pairs = [
  ['auth_date', String(Math.floor(Date.now() / 1000))],
  ['query_id', 'AAtest' + Math.random().toString(36).slice(2, 10)],
  ['signature', createHmac('sha256', 'sig-test').update(String(Math.random())).digest('hex')],
  ['user', JSON.stringify({ id: Number(telegramId), first_name: 'Тест', username })],
];
const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).sort().join('\n');
const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
const hash = createHmac('sha256', secret).update(dataCheckString).digest('hex');
// initData — query-string, hash — последним. Значения кодируем, если не --raw.
const initData =
  pairs.map(([k, v]) => `${k}=${raw ? v : encodeURIComponent(v)}`).join('&') + `&hash=${hash}`;
console.log(initData);
