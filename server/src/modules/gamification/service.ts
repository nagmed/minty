import { eq, sql } from 'drizzle-orm';
import { XP_REWARDS, type GamificationEventType, type GamificationProgress } from '@minty/shared';
import { gamificationEvents, type Db } from '@minty/shared/schema';

/** Названия уровней 1–5; с 6-го — «Магнат» (docs/DESIGN.md). */
const LEVEL_NAMES: Record<number, string> = {
  1: 'Новичок',
  2: 'Практик',
  3: 'Аккуратный',
  4: 'Экономист',
  5: 'Стратег',
};

/** Уровень = floor(sqrt(XP/50)) + 1. */
export function levelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(xp / 50)) + 1;
}

export function levelName(level: number): string {
  return LEVEL_NAMES[level] ?? 'Магнат';
}

/**
 * Начислить XP за действие и вернуть обновлённый прогресс.
 * Паттерн: вызывается из роутов модулей «Подписки» и «Цели» (контракт в AGENTS.md).
 */
export async function awardXp(db: Db, userId: number, type: GamificationEventType): Promise<GamificationProgress> {
  await db.insert(gamificationEvents).values({ userId, type, xp: XP_REWARDS[type] });
  return getProgress(db, userId);
}

export async function getProgress(db: Db, userId: number): Promise<GamificationProgress> {
  const row = await db
    .select({ xp: sql<number>`coalesce(sum(${gamificationEvents.xp}), 0)` })
    .from(gamificationEvents)
    .where(eq(gamificationEvents.userId, userId))
    .get();
  const xp = row?.xp ?? 0;
  const level = levelFromXp(xp);
  return { xp, level, levelName: levelName(level) };
}
