import { useState } from 'react';
import {
  CURRENCIES,
  CURRENCY_SYMBOLS,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_PERIODS,
  PERIOD_LABELS,
  type CreateSubscriptionRequest,
  type Currency,
  type Subscription,
  type SubscriptionCategory,
  type SubscriptionPeriod,
} from '@minty/shared';
import { api, ApiError } from '../../../core/api';

interface SubscriptionFormProps {
  /** null — создание новой подписки. */
  initial: Subscription | null;
  defaultCurrency: Currency;
  onClose: () => void;
  onSaved: () => void;
}

const inputClass =
  'mt-1 w-full rounded-xl border border-sep bg-bg px-3 py-2 text-sm font-medium';
const labelClass = 'mt-3 block text-xs font-semibold text-hint';

export function SubscriptionForm({ initial, defaultCurrency, onClose, onSaved }: SubscriptionFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState<SubscriptionCategory>(initial?.category ?? 'other');
  const [amount, setAmount] = useState(initial ? String(initial.amount / 100) : '');
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? defaultCurrency);
  const [period, setPeriod] = useState<SubscriptionPeriod>(initial?.period ?? 'monthly');
  const [nextChargeAt, setNextChargeAt] = useState(
    initial?.nextChargeAt ?? new Date().toISOString().slice(0, 10),
  );
  const [remindDays, setRemindDays] = useState(initial?.remindDays ?? 1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function submit() {
    const amountMinor = Math.round(Number(amount.replace(',', '.')) * 100);
    if (!name.trim()) return setError('Введите название');
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) return setError('Введите сумму больше нуля');
    if (!nextChargeAt) return setError('Укажите дату следующего списания');

    const body: CreateSubscriptionRequest = {
      name: name.trim(),
      category,
      amount: amountMinor,
      currency,
      period,
      nextChargeAt,
      remindDays,
    };

    setSaving(true);
    setError(null);
    try {
      if (initial) {
        await api(`/api/subscriptions/${initial.id}`, { method: 'PATCH', body });
      } else {
        await api('/api/subscriptions', { method: 'POST', body });
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!initial) return;
    setSaving(true);
    setError(null);
    try {
      await api(`/api/subscriptions/${initial.id}`, { method: 'DELETE' });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ошибка удаления');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end">
      <button type="button" aria-label="Закрыть" onClick={onClose} className="flex-1 bg-black/40" />
      <div className="max-h-[85%] overflow-y-auto rounded-t-3xl bg-card p-4 pb-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-sep" />
        <h2 className="text-lg font-extrabold">{initial ? 'Редактировать подписку' : 'Новая подписка'}</h2>

        <label className={labelClass} htmlFor="sub-name">Название</label>
        <input
          id="sub-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Netflix"
          className={inputClass}
        />

        <label className={labelClass} htmlFor="sub-category">Категория</label>
        <select id="sub-category" value={category} onChange={(e) => setCategory(e.target.value as SubscriptionCategory)} className={inputClass}>
          {SUBSCRIPTION_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.label}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <label className={labelClass} htmlFor="sub-amount">Сумма</label>
            <input
              id="sub-amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="799"
              className={inputClass}
            />
          </div>
          <div className="w-28">
            <label className={labelClass} htmlFor="sub-currency">Валюта</label>
            <select id="sub-currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} className={inputClass}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c} ({CURRENCY_SYMBOLS[c]})
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className={labelClass} htmlFor="sub-period">Период</label>
        <select id="sub-period" value={period} onChange={(e) => setPeriod(e.target.value as SubscriptionPeriod)} className={inputClass}>
          {SUBSCRIPTION_PERIODS.map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABELS[p]}
            </option>
          ))}
        </select>

        <label className={labelClass} htmlFor="sub-date">Дата следующего списания</label>
        <input
          id="sub-date"
          type="date"
          value={nextChargeAt}
          onChange={(e) => setNextChargeAt(e.target.value)}
          className={inputClass}
        />

        <label className={labelClass} htmlFor="sub-remind">Напомнить за</label>
        <select id="sub-remind" value={remindDays} onChange={(e) => setRemindDays(Number(e.target.value))} className={inputClass}>
          <option value={0}>В день списания</option>
          {[1, 2, 3, 5, 7].map((d) => (
            <option key={d} value={d}>
              За {d} {d === 1 ? 'день' : 'дн.'}
            </option>
          ))}
        </select>

        {error && <p className="mt-3 text-sm text-danger">{error}</p>}

        <div className="mt-4 flex gap-2">
          {initial && (
            <button
              type="button"
              disabled={saving}
              onClick={() => (confirmDelete ? void remove() : setConfirmDelete(true))}
              className="rounded-xl bg-danger/15 px-3 py-2.5 text-sm font-semibold text-danger"
            >
              {confirmDelete ? 'Точно удалить?' : 'Удалить'}
            </button>
          )}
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
            {saving ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </div>
      </div>
    </div>
  );
}
