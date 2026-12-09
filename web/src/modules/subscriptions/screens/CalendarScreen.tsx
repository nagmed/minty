import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  WEEKDAYS_MON_FIRST,
  formatDayShort,
  formatMoney,
  formatMonthTitle,
  parseDay,
  type CalendarChargeEntry,
  type Currency,
  type SubscriptionsCalendarResponse,
} from '@minty/shared';
import { api, ApiError } from '../../../core/api';

interface Cursor {
  y: number;
  m: number;
}

function shiftCursor({ y, m }: Cursor, delta: number): Cursor {
  const total = y * 12 + (m - 1) + delta;
  return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 + 1 };
}

export default function CalendarScreen() {
  const [cursor, setCursor] = useState<Cursor>(() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1 };
  });
  const [data, setData] = useState<SubscriptionsCalendarResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const monthParam = `${cursor.y}-${String(cursor.m).padStart(2, '0')}`;

  const load = useCallback(() => {
    api<SubscriptionsCalendarResponse>(`/api/subscriptions/calendar?month=${monthParam}`).then(
      (res) => {
        setData(res);
        setError(null);
        setSelected((cur) => (cur && cur.startsWith(`${res.month}-`) ? cur : res.today));
      },
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Ошибка загрузки'),
    );
  }, [monthParam]);

  useEffect(load, [load]);

  const dayMap = useMemo(
    () => new Map((data?.days ?? []).map((d) => [d.date, d])),
    [data],
  );

  const dayCharges: CalendarChargeEntry[] = useMemo(
    () => (data && selected ? data.charges.filter((c) => c.date === selected) : []),
    [data, selected],
  );

  const daysInMonth = useMemo(() => {
    const parts = parseDay(`${monthParam}-01`);
    if (!parts) return 30;
    return new Date(Date.UTC(parts.y, parts.m, 0)).getUTCDate();
  }, [monthParam]);

  if (error) {
    return (
      <div>
        <h1 className="mx-1 mb-3 mt-1 text-[22px] font-extrabold">Календарь</h1>
        <div className="rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Не удалось загрузить календарь</p>
          <p className="mt-1 text-xs text-hint">{error}</p>
        </div>
      </div>
    );
  }

  const currency = (code: string): Currency => (code === 'USD' || code === 'EUR' ? code : 'RUB');

  return (
    <div>
      <h1 className="mx-1 mb-3 mt-1 text-[22px] font-extrabold">Календарь</h1>

      <div className="mb-3 rounded-2xl bg-card p-4">
        <div className="flex items-center justify-between">
          <b>{formatMonthTitle(cursor.y, cursor.m)}</b>
          <div className="flex gap-1">
            <button
              type="button"
              aria-label="Предыдущий месяц"
              onClick={() => setCursor((c) => shiftCursor(c, -1))}
              className="h-8 w-8 rounded-xl bg-bg text-lg font-bold"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Следующий месяц"
              onClick={() => setCursor((c) => shiftCursor(c, 1))}
              className="h-8 w-8 rounded-xl bg-bg text-lg font-bold"
            >
              ›
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS_MON_FIRST.map((wd) => (
            <div key={wd} className="text-[10px] font-semibold uppercase text-hint">
              {wd}
            </div>
          ))}
          {Array.from({ length: data?.firstWeekday ?? 0 }).map((_, i) => (
            <div key={`blank-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const d = i + 1;
            const date = `${monthParam}-${String(d).padStart(2, '0')}`;
            const info = dayMap.get(date);
            const isToday = data?.today === date;
            const isSelected = selected === date;
            const tone = info && info.spent > 0 && info.upcoming === 0 ? 'text-ok' : 'text-accent';
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelected(date)}
                className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl py-1 text-[13px] font-semibold ${
                  isSelected ? 'bg-accent text-accent-text' : isToday ? 'bg-accent-soft' : 'bg-bg'
                }`}
              >
                <span>{d}</span>
                {info && info.total > 0 && (
                  <span className={`text-[9px] font-bold ${isSelected ? 'text-accent-text' : tone}`}>
                    {Math.round(info.total / 100).toLocaleString('ru-RU')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {data && (
          <div className="mt-3 flex gap-2">
            <div className="flex-1 rounded-xl bg-ok/10 px-3 py-2 text-xs font-semibold text-ok">
              ✓ Списано: {formatMoney(data.spentTotal, data.currency)}
            </div>
            <div className="flex-1 rounded-xl bg-accent-soft px-3 py-2 text-xs font-semibold text-accent">
              Впереди: {formatMoney(data.upcomingTotal, data.currency)}
            </div>
          </div>
        )}
      </div>

      {selected && data && (
        <>
          <h2 className="mx-1 mb-2 mt-4 text-sm font-bold">
            {formatDayShort(selected)}
            {dayCharges.length === 0 ? ' · списаний нет' : ''}
          </h2>
          {dayCharges.length > 0 && (
            <div className="divide-y divide-sep rounded-2xl bg-card px-4">
              {dayCharges.map((charge, idx) => (
                <div key={`${charge.subscriptionId}-${idx}`} className="flex items-center gap-3 py-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      charge.status === 'spent' ? 'bg-ok/15 text-ok' : 'bg-accent-soft text-accent'
                    }`}
                  >
                    {charge.status === 'spent' ? '✓' : '→'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold">{charge.name}</div>
                    <div className="mt-0.5 text-xs text-hint">
                      {charge.status === 'spent' ? 'списано' : 'будет списано'}
                    </div>
                  </div>
                  <div className="shrink-0 text-sm font-bold">
                    {formatMoney(charge.amount, currency(charge.currency))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
