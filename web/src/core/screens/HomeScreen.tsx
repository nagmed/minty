import { useEffect, useState } from 'react';
import { CURRENCIES, CURRENCY_SYMBOLS, type Currency, type User } from '@minty/shared';
import { api, ApiError } from '../api';

export function HomeScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timezoneDraft, setTimezoneDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    api<User>('/api/me').then(
      (u) => {
        setUser(u);
        setTimezoneDraft(u.timezone);
      },
      (e: unknown) =>
        setError(e instanceof ApiError ? e.message : 'Ошибка загрузки профиля'),
    );
  }, []);

  async function save(patch: { currency?: Currency; timezone?: string }) {
    setError(null);
    setNotice(null);
    try {
      const updated = await api<User>('/api/me', { method: 'PATCH', body: patch });
      setUser(updated);
      if (patch.timezone !== undefined) setTimezoneDraft(updated.timezone);
      setNotice('Сохранено');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ошибка сохранения');
    }
  }

  return (
    <div>
      <h1 className="mx-1 mb-3 mt-1 text-[22px] font-extrabold">Главная</h1>

      {error && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Профиль недоступен</p>
          <p className="mt-1 text-xs text-hint">{error}</p>
        </div>
      )}

      {user && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-lg font-extrabold text-accent">
              {user.firstName.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="text-sm font-bold">
                {user.firstName}
                {user.lastName ? ` ${user.lastName}` : ''}
              </div>
              <div className="text-xs text-hint">
                {user.username ? `@${user.username}` : `id ${user.telegramId}`}
              </div>
            </div>
          </div>

          <label className="mt-4 block text-xs font-semibold text-hint" htmlFor="currency">
            Валюта по умолчанию
          </label>
          <select
            id="currency"
            value={user.currency}
            onChange={(e) => void save({ currency: e.target.value as Currency })}
            className="mt-1 w-full rounded-xl border border-sep bg-bg px-3 py-2 text-sm font-medium"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c} ({CURRENCY_SYMBOLS[c]})
              </option>
            ))}
          </select>

          <label className="mt-3 block text-xs font-semibold text-hint" htmlFor="timezone">
            Часовой пояс (для напоминаний)
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="timezone"
              value={timezoneDraft}
              onChange={(e) => setTimezoneDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && timezoneDraft !== user.timezone) {
                  void save({ timezone: timezoneDraft });
                }
              }}
              placeholder="Europe/Moscow"
              className="min-w-0 flex-1 rounded-xl border border-sep bg-bg px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={!timezoneDraft || timezoneDraft === user.timezone}
              onClick={() => void save({ timezone: timezoneDraft })}
              className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-accent-text disabled:opacity-40"
            >
              Сохранить
            </button>
          </div>

          {notice && <p className="mt-2 text-xs text-ok">{notice}</p>}
        </div>
      )}

      <div className="rounded-2xl bg-card p-4">
        <p className="text-sm font-semibold">Дашборд появится на этапе 3</p>
        <p className="mt-1 text-xs text-hint">
          Здесь будет hero-карточка подписок и ближайшие списания.
        </p>
      </div>
    </div>
  );
}
