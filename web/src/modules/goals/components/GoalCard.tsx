import { formatDayGenitive, formatMoney, type Goal } from '@minty/shared';

/** Градиент прогресса целей — токен из docs/DESIGN.md. */
const GOAL_GRADIENT = 'linear-gradient(90deg, #34c759, #30b0c7)';

function pctOf(goal: Goal): number {
  return Math.min(100, Math.round((goal.saved / goal.amount) * 100));
}

export function GoalProgressBar({ pct, className = 'mt-2' }: { pct: number; className?: string }) {
  return (
    <div className={`h-2.5 overflow-hidden rounded-full bg-sep ${className}`}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.max(pct, 0)}%`, background: GOAL_GRADIENT }}
      />
    </div>
  );
}

interface GoalCardProps {
  goal: Goal;
  /** Кнопка «Пополнить»; для закрытых целей не передаётся. */
  onDeposit?: (goal: Goal) => void;
}

/** Крупная карточка цели по макету design/mockup.html («Цели»). */
export function GoalCard({ goal, onDeposit }: GoalCardProps) {
  const pct = pctOf(goal);
  const rest = Math.max(goal.amount - goal.saved, 0);

  return (
    <div className="mb-3 rounded-2xl bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0 truncate text-[15px] font-bold">
          {goal.icon} {goal.name}
        </div>
        <div className="shrink-0 text-[15px] font-bold text-ok">{pct}%</div>
      </div>
      <div className="mt-0.5 text-xs text-hint">
        {formatMoney(goal.saved, goal.currency)} из {formatMoney(goal.amount, goal.currency)}
        {' · '}
        {rest > 0 ? `осталось ${formatMoney(rest, goal.currency)}` : 'цель достигнута 🎉'}
        {goal.deadline ? ` · до ${formatDayGenitive(goal.deadline)}` : ''}
      </div>
      <GoalProgressBar pct={pct} className="mt-2.5" />
      {onDeposit && (
        <button
          type="button"
          onClick={() => onDeposit(goal)}
          className="mt-3 w-full rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-accent-text"
        >
          Пополнить
        </button>
      )}
    </div>
  );
}
