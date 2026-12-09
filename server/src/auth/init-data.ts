import { createHmac, timingSafeEqual } from 'node:crypto';

/** Допустимый возраст initData в секундах (окно Telegram — сутки). */
const MAX_AUTH_AGE_SEC = 86_400;

export interface TelegramInitUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

export class InitDataError extends Error {}

/**
 * Проверка подписи Telegram initData (Mini Apps):
 * secret = HMAC-SHA256(key="WebAppData", msg=BOT_TOKEN),
 * hash = HMAC-SHA256(key=secret, msg=data_check_string),
 * где data_check_string — пары key=value (без hash), отсортированные по ключу
 * и соединённые переносами строк.
 */
export function validateInitData(initData: string, botToken: string): TelegramInitUser {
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

  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(checkString).digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  const receivedBuf = Buffer.from(hash, 'hex');
  if (expectedBuf.length !== receivedBuf.length || !timingSafeEqual(expectedBuf, receivedBuf)) {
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
