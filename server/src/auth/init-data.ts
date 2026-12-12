/** Допустимый возраст initData в секундах (окно Telegram — сутки). */
const MAX_AUTH_AGE_SEC = 86_400;
const encoder = new TextEncoder();

export interface TelegramInitUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

export class InitDataError extends Error {}

async function hmacSha256(key: BufferSource, message: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Проверка подписи Telegram initData (Mini Apps) через Web Crypto:
 * secret = HMAC-SHA256(key="WebAppData", msg=BOT_TOKEN),
 * hash = HMAC-SHA256(key=secret, msg=data_check_string),
 * где data_check_string — пары key=value (без hash), отсортированные по ключу
 * и соединённые переносами строк.
 */
export async function validateInitData(initData: string, botToken: string): Promise<TelegramInitUser> {
  const params = new URLSearchParams(initData);

  const hash = params.get('hash');
  if (!hash) throw new InitDataError('initData без hash');

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || authDate <= 0) {
    throw new InitDataError('initData без корректного auth_date');
  }
  if (Math.abs(Date.now() / 1000 - authDate) > MAX_AUTH_AGE_SEC) {
    throw new InitDataError('initData устарел');
  }

  params.delete('hash');
  const checkString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secret = await hmacSha256(encoder.encode('WebAppData'), botToken);
  const expected = toHex(await hmacSha256(secret, checkString));
  if (!safeEqualHex(expected, hash.toLowerCase())) {
    throw new InitDataError('неверная подпись initData');
  }

  const userRaw = params.get('user');
  if (!userRaw) throw new InitDataError('initData без user');
  const user = JSON.parse(userRaw) as TelegramInitUser;
  if (typeof user.id !== 'number' || typeof user.first_name !== 'string') {
    throw new InitDataError('некорректный user в initData');
  }
  return user;
}
