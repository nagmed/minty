import { init, miniApp } from '@telegram-apps/sdk';

export function initTelegram(): void {
  try {
    init();
    miniApp.ready();
  } catch {
    // Открыто вне Telegram (обычный браузер) — работаем без SDK.
  }
}
