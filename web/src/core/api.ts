import { retrieveRawInitData } from '@telegram-apps/sdk';

/** Raw initData текущего Mini App; вне Telegram — undefined (API ответит 401). */
export function getInitData(): string | undefined {
  try {
    return retrieveRawInitData();
  } catch {
    return undefined;
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** fetch к своему API: подставляет initData в заголовок, JSON — прозрачно. */
export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const initData = getInitData();
  if (initData) headers['x-telegram-init-data'] = initData;

  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const res = await fetch(path, { method: options.method ?? 'GET', headers, body });
  if (!res.ok) {
    const message =
      res.status === 401 ? 'Откройте Mini App через кнопку в боте' : `HTTP ${res.status}`;
    throw new ApiError(res.status, message);
  }
  return res.json() as Promise<T>;
}
