import { useCallback, useEffect, useState } from 'react';
import {
  formatDayShort,
  formatMoney,
  DAY_MS,
  PERIOD_LABELS,
  SUBSCRIPTION_CATEGORIES,
  type Subscription,
  type SubscriptionCharge,
  type SubscriptionListResponse,
  type SubscriptionSummary,
} from '@minty/shared';
import { api, ApiError } from '../../../core/api';
import { SubscriptionForm } from '../components/SubscriptionForm';

function categoryIcon(category: string): string {
  return SUBSCRIPTION_CATEGORIES.find((c) => c.id === category)?.icon ?? '📦';
}

/** Дней до даты по часам устройства (телефон пользователя — в его часовом поясе). */
function daysUntil(day: string): number {
  const target = new Date(`${day}T00:00:00`).getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today.getTime()) / DAY_MS);
}

function soonBadge(days: number): string | null {
  if (days === 0) return 'сегодня';
  if (days === 1) return 'завтра';
  if (days > 1 && days <= 3) return `через ${days} дн.`;
  return null;
}

export default function SubscriptionsScreen() {
  const [items, setItems] = useState<Subscription[]>([]);
  const [summary, setSummary] = useState<SubscriptionSummary | null>(null);
  const [history, setHistory] = useState<SubscriptionCharge[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);

  const load = useCallback(() => {
    Promise.all([
      api<SubscriptionListResponse>('/api/subscriptions'),
      api<{ items: SubscriptionCharge[] }>('/api/subscriptions/charges?limit=20'),
    ]).then(
      ([list, charges]) => {
        setItems(list.items);
        setSummary(list.summary);
        setHistory(charges.items);
        setError(null);
      },
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Ошибка загрузки'),
    );
  }, []);

  useEffect(load, [load]);

  // FAB «+» из ядра открывает форму добавления.
  useEffect(() => {
    const onFab = () => {
      setEditing(null);
      setFormOpen(true);
    };
    window.addEventListener('minty:fab', onFab);
    return () => window.removeEventListener('minty:fab', onFab);
  }, []);

  const nearest = items[0];
  const nearestPhrase = nearest
    ? daysUntil(nearest.nextChargeAt) === 0
      ? 'сегодня'
      : daysUntil(nearest.nextChargeAt) === 1
        ? 'завтра'
        : formatDayShort(nearest.nextChargeAt)
    : null;

  return (
    <div>
      <h1 className="mx-1 mb-3 mt-1 text-[22px] font-extrabold">Подписки</h1>

      {error && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Не удалось загрузить подписки</p>
          <p className="mt-1 text-xs text-hint">{error}</p>
        </div>
      )}

      {summary && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <div className="text-xs font-medium text-hint">Уходит на подписки в месяц</div>
          <div className="mt-1 text-[28px] font-extrabold leading-none">
            {formatMoney(summary.monthlyTotal, summary.currency)}
          </div>
          <div className="mt-2 text-xs text-hint">
            {summary.activeCount} активных
            {nearestPhrase ? ` · ближайшее списание ${nearestPhrase}` : ''}
          </div>
        </div>
      )}

      {items.length === 0 && !error && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Пока пусто</p>
          <p className="mt-1 text-xs text-hint">Добавьте первую подписку кнопкой «+» внизу.</p>
        </div>
      )}

      {items.length > 0 && (
        <div className="mb-3 divide-y divide-sep rounded-2xl bg-card px-4">
          {items.map((sub) => {
            const days = daysUntil(sub.nextChargeAt);
            const soon = days >= 0 ? soonBadge(days) : null;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  setEditing(sub);
                  setFormOpen(true);
                }}
                className="flex w-full items-center gap-3 py-3 text-left"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-lg">
                  {categoryIcon(sub.category)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                    <span className="truncate">{sub.name}</span>
                    {sub.priceIncreased && (
                      <span className="rounded-full bg-danger/15 px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                        ↑ подорожал
                      </span>
                    )}
                    {soon && (
                      <span className="rounded-full bg-warn/15 px-1.5 py-0.5 text-[10px] font-semibold text-warn">
                        {soon}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-hint">
                    {formatDayShort(sub.nextChargeAt)} · {PERIOD_LABELS[sub.period]}
                    {sub.priceIncreased && sub.previousAmount !== null
                      ? ` · было ${formatMoney(sub.previousAmount, sub.currency)}`
                      : sub.remindDays > 0
                        ? ` · напомнить за ${sub.remindDays} дн.`
                        : ''}
                  </div>
                </div>
                <div className="shrink-0 text-sm font-bold">{formatMoney(sub.amount, sub.currency)}</div>
              </button>
            );
          })}
        </div>
      )}

      {history.length > 0 && (
        <>
          <h2 className="mx-1 mb-2 mt-4 text-sm font-bold">История списаний</h2>
          <div className="divide-y divide-sep rounded-2xl bg-card px-4">
            {history.map((charge) => (
              <div key={charge.id} className="flex w-full items-center gap-3 py-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ok/15 text-sm font-bold text-ok">
                  ✓
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-bold">
                    <span className="truncate">{charge.subscriptionName}</span>
                    {charge.priceIncreased && (
                      <span className="rounded-full bg-danger/15 px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                        ↑ подорожал
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-hint">{formatDayShort(charge.chargedAt)} · списано</div>
                </div>
                <div className="shrink-0 text-sm font-bold">{formatMoney(charge.amount, charge.currency)}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {formOpen && summary && (
        <SubscriptionForm
          initial={editing}
          defaultCurrency={summary.currency}
          onClose={() => setFormOpen(false)}
          onSaved={load}
        />
      )}
    </div>
  );
}
