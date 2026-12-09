import { useCallback, useEffect, useState } from 'react';
import {
  CURRENCY_SYMBOLS,
  formatDayShort,
  formatMoney,
  type StatsResponse,
} from '@minty/shared';
import { api, ApiError } from '../../../core/api';
import { BarChart, Bar, Cell, PieChart, Pie, ResponsiveContainer, XAxis } from 'recharts';

/** Фиксированные контрастные цвета сегментов доната (не из tg-темы, читаемы в обеих). */
const DONUT_COLORS = [
  '#3390ec',
  '#34c759',
  '#bf5af2',
  '#ff9500',
  '#30b0c7',
  '#ff375f',
  '#ffd60a',
  '#8e8e93',
  '#ff453a',
];

type Period = string; // '2026' | 'all'

function periodLabel(period: Period, currentYear: number): string {
  return period === 'all' ? 'Всё время' : period === String(currentYear) ? `${period} · год` : period;
}

export default function StatsScreen() {
  const currentYear = new Date().getFullYear();
  const [period, setPeriod] = useState<Period>(String(currentYear));
  const [data, setData] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<StatsResponse>(`/api/stats?period=${encodeURIComponent(period)}`).then(
      (res) => {
        setData(res);
        setError(null);
      },
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Ошибка загрузки'),
    );
  }, [period]);

  useEffect(load, [load]);

  const hasCharges = (data?.total ?? 0) > 0;

  return (
    <div>
      <h1 className="mx-1 mb-3 mt-1 flex items-center justify-between text-[22px] font-extrabold">
        Статистика
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          aria-label="Период"
          className="rounded-full bg-accent-soft px-3 py-1.5 text-xs font-bold text-accent outline-none"
        >
          <option value={String(currentYear)}>{currentYear}</option>
          <option value={String(currentYear - 1)}>{currentYear - 1}</option>
          <option value="all">Всё время</option>
        </select>
      </h1>

      {error && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Не удалось загрузить статистику</p>
          <p className="mt-1 text-xs text-hint">{error}</p>
        </div>
      )}

      {!error && data && !hasCharges && (
        <div className="mb-3 rounded-2xl bg-card p-4">
          <p className="text-sm font-semibold">Списаний нет</p>
          <p className="mt-1 text-xs text-hint">
            За период «{periodLabel(period, currentYear)}» списаний в {CURRENCY_SYMBOLS[data.currency]} не было —
            графики появятся после первых списаний.
          </p>
        </div>
      )}

      {data && hasCharges && (
        <>
          <div className="mb-3 rounded-2xl bg-card p-4">
            <div className="flex items-center gap-4">
              <div className="relative h-[140px] w-[140px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.categories}
                      dataKey="total"
                      nameKey="label"
                      innerRadius="62%"
                      outerRadius="100%"
                      paddingAngle={2}
                      stroke="none"
                      cornerRadius={4}
                    >
                      {data.categories.map((_, i) => (
                        <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <b className="text-[15px]">{formatMoney(data.total, data.currency)}</b>
                  <span className="text-[10px] text-hint">
                    {period === 'all' ? 'всего' : 'за период'}
                  </span>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                {data.categories.map((c, i) => (
                  <div key={c.category} className="flex items-center gap-2 py-[3px] text-xs">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }}
                    />
                    <span className="truncate">
                      {c.icon} {c.label}
                    </span>
                    <span className="ml-auto shrink-0 font-bold">{formatMoney(c.total, data.currency)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {data.months.length > 0 && (
            <div className="mb-3 rounded-2xl bg-card p-4">
              <div className="mb-2 text-xs font-semibold text-hint">Списания по месяцам</div>
              <ResponsiveContainer width="100%" height={120}>
                <BarChart data={data.months} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 10, fill: 'var(--hint)' }}
                  />
                  <Bar dataKey="total" radius={[6, 6, 3, 3]} fill="var(--accent)" opacity={0.85} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </>
      )}

      {data && (
        <div className="mb-3 flex gap-3 rounded-2xl bg-card p-4">
          <div className="text-2xl">💡</div>
          <div className="min-w-0 flex-1">
            <b className="text-sm">{formatMoney(data.yearlyTotal, data.currency)} в год на подписки</b>
            <div className="mt-0.5 text-xs text-hint">
              {data.increasesCount > 0
                ? `Подписки подорожали на ${formatMoney(data.increasesTotal, data.currency)} за период (${data.increasesCount})`
                : 'Подорожаний за период не было'}
            </div>
            {data.increases.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {data.increases.map((inc) => (
                  <div key={`${inc.subscriptionId}-${inc.chargedAt}`} className="flex items-center gap-2 text-xs">
                    <span className="shrink-0">{inc.name}</span>
                    <span className="truncate text-hint">
                      {formatDayShort(inc.chargedAt)} · было {formatMoney(inc.from, data.currency)} →{' '}
                      <b>{formatMoney(inc.to, data.currency)}</b>
                    </span>
                    <span className="ml-auto shrink-0 font-bold text-danger">+{formatMoney(inc.diff, data.currency)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
