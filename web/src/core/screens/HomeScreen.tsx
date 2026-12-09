import { useEffect, useState } from 'react';
import {
  CURRENCIES,
  CURRENCY_SYMBOLS,
  SUBSCRIPTION_CATEGORIES,
  formatDayShort,
  formatMoney,
  type Currency,
  type GamificationProgress,
  type Goal,
  type GoalListResponse,
  type SubscriptionSummary,
  type User,
} from '@minty/shared';
import { api, ApiError } from '../api';

function categoryIcon(category: string): string {
  return SUBSCRIPTION_CATEGORIES.find((c) => c.id === category)?.icon ?? '📦';
}

export function HomeScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [summary, setSummary] = useState<SubscriptionSummary | null>(null);
  const [progress, setProgress] = useState<GamificationProgress | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [timezoneDraft, setTimezoneDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api<User>('/api/me'), api<SubscriptionSummary>('/api/subscriptions/summary')]).then(
      ([u, s]) => {
        setUser(u);
        setSummary(s);
        setTimezoneDraft(u.timezone);
      },
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Ошибка загрузки'),
    );
    // Чип уровня и мини-блок целей — «мягкие»: падение не должно ронять дашборд.
    api<GamificationProgress>('/api/gamification/progress').then(
      (p) => setProgress(p),
      () => setProgress(null),
    );
    api<GoalListResponse>('/api/goals').then(
      (g) => setGoals(g.items),
      () => setGoals([]),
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
      <div className="mx-1 mb-3 mt-1 flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-extrabold">
          {user ? `Привет, ${user.firstName} 👋` : 'Главная'}
        </h1>
        {progress && (
          <span className="shrink-0 rounded-full bg-accent-soft px-3 py-1.5 text-xs font-bold text-accent">
            ⭐ Ур. {progress.level} · {progress.levelName}
          </span>
        )}
      </div>

      {error && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Профиль недоступен</p>
          <p className="mt-1 text-xs text-hint">{error}</p>
        </div>
      )}

      {summary && (
        <>
          <div className="mb-3 rounded-2xl bg-card p-4">
            <div className="text-xs font-medium text-hint">Подписки в месяц</div>
            <div className="mt-1 text-[32px] font-extrabold leading-none">
              {formatMoney(summary.monthlyTotal, summary.currency)}
            </div>
            <div className="mt-2 text-xs text-hint">
              {summary.activeCount} активных · {formatMoney(summary.yearlyTotal, summary.currency)} в год
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <div className="rounded-full bg-ok/10 px-3 py-1.5 text-xs font-semibold text-ok">
                ✓ Списано в {summary.spentMonthName}: {formatMoney(summary.spentThisMonth, summary.currency)}
              </div>
              <div className="rounded-full bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent">
                Осталось списаний: {summary.chargesLeft}
              </div>
            </div>
          </div>

          <h2 className="mx-1 mb-2 text-sm font-bold">Ближайшие списания</h2>
          {summary.upcoming.length === 0 ? (
            <div className="mb-3 rounded-2xl bg-card p-4">
              <p className="text-sm text-hint">Подписок пока нет — добавьте первую во вкладке «Подписки».</p>
            </div>
          ) : (
            <div className="mb-3 divide-y divide-sep rounded-2xl bg-card px-4">
              {summary.upcoming.map((charge) => (
                <div key={charge.subscriptionId} className="flex items-center gap-3 py-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-lg">
                    {categoryIcon(charge.category)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold">{charge.name}</div>
                    <div className="mt-0.5 text-xs text-hint">{formatDayShort(charge.date)}</div>
                  </div>
                  <div className="shrink-0 text-sm font-bold">
                    {formatMoney(charge.amount, charge.currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {goals.some((goal) => goal.status === 'active') && (
        <>
          <h2 className="mx-1 mb-2 text-sm font-bold">Цели</h2>
          <div className="mb-3">
            {goals
              .filter((goal) => goal.status === 'active')
              .slice(0, 3)
              .map((goal) => {
                const pct = Math.min(100, Math.round((goal.saved / goal.amount) * 100));
                return (
                  <div key={goal.id} className="mb-3 rounded-2xl bg-card p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0 truncate text-sm font-bold">
                        {goal.icon} {goal.name}
                      </div>
                      <div className="shrink-0 text-sm font-bold text-ok">{pct}%</div>
                    </div>
                    <div className="mt-0.5 text-xs text-hint">
                      {formatMoney(goal.saved, goal.currency)} из {formatMoney(goal.amount, goal.currency)}
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-sep">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: 'linear-gradient(90deg, #34c759, #30b0c7)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </>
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
    </div>
  );
}
