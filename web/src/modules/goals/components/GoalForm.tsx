import { useState } from 'react';
import type { CreateGoalRequest, Currency } from '@minty/shared';
import { api, ApiError } from '../../../core/api';

const GOAL_ICONS = ['🎯', '✈️', '💻', '🚗', '🏠', '🎓', '💍', '🌴', '🐈', '🎮'];

const inputClass = 'mt-1 w-full rounded-xl border border-sep bg-bg px-3 py-2 text-sm font-medium';
const labelClass = 'mt-3 block text-xs font-semibold text-hint';

interface GoalFormProps {
  defaultCurrency: Currency;
  onClose: () => void;
  onSaved: () => void;
}

/** Шторка создания цели (FAB «+» на табе «Цели»). */
export function GoalForm({ defaultCurrency, onClose, onSaved }: GoalFormProps) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🎯');
  const [amount, setAmount] = useState('');
  const [deadline, setDeadline] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const amountMinor = Math.round(Number(amount.replace(',', '.')) * 100);
    if (!name.trim()) return setError('Введите название');
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) return setError('Введите сумму больше нуля');

    const body: CreateGoalRequest = {
      name: name.trim(),
      icon,
      amount: amountMinor,
      ...(deadline ? { deadline } : {}),
    };

    setSaving(true);
    setError(null);
    try {
      await api('/api/goals', { method: 'POST', body });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end">
      <button type="button" aria-label="Закрыть" onClick={onClose} className="flex-1 bg-black/40" />
      <div className="max-h-[85%] overflow-y-auto rounded-t-3xl bg-card p-4 pb-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-sep" />
        <h2 className="text-lg font-extrabold">Новая цель</h2>

        <label className={labelClass} htmlFor="goal-name">Название</label>
        <input
          id="goal-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Отпуск в Турции"
          className={inputClass}
        />

        <span className={labelClass}>Иконка</span>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {GOAL_ICONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => setIcon(emoji)}
              className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg ${
                icon === emoji ? 'bg-accent-soft ring-2 ring-accent' : 'bg-bg'
              }`}
            >
              {emoji}
            </button>
          ))}
        </div>

        <label className={labelClass} htmlFor="goal-amount">
          Целевая сумма, {defaultCurrency}
        </label>
        <input
          id="goal-amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          placeholder="200 000"
          className={inputClass}
        />

        <label className={labelClass} htmlFor="goal-deadline">Дедлайн (необязательно)</label>
        <input
          id="goal-deadline"
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          className={inputClass}
        />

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
            {saving ? 'Сохраняем…' : 'Создать цель'}
          </button>
        </div>
      </div>
    </div>
  );
}
