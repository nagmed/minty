import { useCallback, useEffect, useState } from 'react';
import { formatMoney, type Currency, type Goal, type GoalListResponse, type User } from '@minty/shared';
import { api, ApiError } from '../../../core/api';
import { GoalCard } from '../components/GoalCard';
import { GoalForm } from '../components/GoalForm';
import { DepositSheet } from '../components/DepositSheet';

export default function GoalsScreen() {
  const [items, setItems] = useState<Goal[]>([]);
  const [currency, setCurrency] = useState<Currency>('RUB');
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [depositGoal, setDepositGoal] = useState<Goal | null>(null);

  const load = useCallback(() => {
    Promise.all([api<GoalListResponse>('/api/goals'), api<User>('/api/me')]).then(
      ([list, user]) => {
        setItems(list.items);
        setCurrency(user.currency);
        setError(null);
      },
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Ошибка загрузки'),
    );
  }, []);

  useEffect(load, [load]);

  // FAB «+» из ядра создаёт цель (паттерн этапа 3; экран смонтирован только на своём табе).
  useEffect(() => {
    const onFab = () => setFormOpen(true);
    window.addEventListener('minty:fab', onFab);
    return () => window.removeEventListener('minty:fab', onFab);
  }, []);

  const active = items.filter((goal) => goal.status === 'active');
  const closed = items.filter((goal) => goal.status === 'closed');

  return (
    <div>
      <h1 className="mx-1 mb-3 mt-1 text-[22px] font-extrabold">Цели</h1>

      {error && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Не удалось загрузить цели</p>
          <p className="mt-1 text-xs text-hint">{error}</p>
        </div>
      )}

      {items.length === 0 && !error && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Пока пусто</p>
          <p className="mt-1 text-xs text-hint">Добавьте первую цель кнопкой «+» внизу.</p>
        </div>
      )}

      {active.map((goal) => (
        <GoalCard key={goal.id} goal={goal} onDeposit={setDepositGoal} />
      ))}

      {closed.length > 0 && (
        <>
          <h2 className="mx-1 mb-2 mt-4 text-sm font-bold">Выполненные ✅</h2>
          {closed.map((goal) => (
            <div key={goal.id} className="mb-3 rounded-2xl bg-card p-4 opacity-70">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ok/15 text-lg">
                  {goal.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{goal.name}</div>
                  <div className="mt-0.5 text-xs text-ok">
                    Накоплено {formatMoney(goal.saved, goal.currency)} · цель выполнена 🎉
                  </div>
                </div>
              </div>
            </div>
          ))}
        </>
      )}

      {formOpen && <GoalForm defaultCurrency={currency} onClose={() => setFormOpen(false)} onSaved={load} />}
      {depositGoal && (
        <DepositSheet goal={depositGoal} onClose={() => setDepositGoal(null)} onDeposited={load} />
      )}
    </div>
  );
}
