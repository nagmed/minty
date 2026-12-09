import { useState } from 'react';
import { XP_REWARDS, formatMoney, type Currency, type Goal } from '@minty/shared';
import { api, ApiError } from '../../../core/api';

interface DepositSheetProps {
  goal: Goal;
  onClose: () => void;
  onDeposited: () => void;
}

/** Шторка пополнения цели: сумма → POST /api/goals/:id/deposits (+25 XP). */
export function DepositSheet({ goal, onClose, onDeposited }: DepositSheetProps) {
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const amountMinor = Math.round(Number(amount.replace(',', '.')) * 100);
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) return setError('Введите сумму больше нуля');

    setSaving(true);
    setError(null);
    try {
      await api(`/api/goals/${goal.id}/deposits`, { method: 'POST', body: { amount: amountMinor } });
      onDeposited();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ошибка пополнения');
    } finally {
      setSaving(false);
    }
  }

  const rest = Math.max(goal.amount - goal.saved, 0);

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end">
      <button type="button" aria-label="Закрыть" onClick={onClose} className="flex-1 bg-black/40" />
      <div className="rounded-t-3xl bg-card p-4 pb-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-sep" />
        <h2 className="text-lg font-extrabold">
          {goal.icon} Пополнить «{goal.name}»
        </h2>
        <p className="mt-1 text-xs text-hint">
          Накоплено {formatMoney(goal.saved, goal.currency)} из{' '}
          {formatMoney(goal.amount, goal.currency)}
          {rest > 0 ? ` · осталось ${formatMoney(rest, goal.currency)}` : ''}
        </p>

        <label className="mt-3 block text-xs font-semibold text-hint" htmlFor="deposit-amount">
          Сумма, {goal.currency}
        </label>
        <input
          id="deposit-amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void submit();
          }}
          inputMode="decimal"
          placeholder="10 000"
          autoFocus
          className="mt-1 w-full rounded-xl border border-sep bg-bg px-3 py-2 text-sm font-medium"
        />
        <p className="mt-1.5 text-xs text-hint">+{XP_REWARDS.goal_deposit} XP за пополнение</p>

        {error && <p className="mt-3 text-sm text-danger">{error}</p>}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="flex-1 rounded-xl bg-bg px-3 py-2.5 text-sm font-semibold"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit()}
            className="flex-1 rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-accent-text disabled:opacity-40"
          >
            {saving ? 'Пополняем…' : 'Пополнить'}
          </button>
        </div>
      </div>
    </div>
  );
}
