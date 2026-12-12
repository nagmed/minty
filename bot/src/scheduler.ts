// Планировщик модуля «Подписки»: вызывается из Cron Trigger Cloudflare Worker
// каждую минуту. Работает в дневной сетке часового пояса пользователя:
//   1. напоминание «за N дней» до списания (один раз на дату);
//   2. наступившие списания: запись в историю, сдвиг nextChargeAt, сообщение в чат
//      (с детектором подорожаний; catch-up при простое; идемпотентность по unique-ключу).
import { desc, eq } from 'drizzle-orm';
import type { Bot } from 'grammy';
import {
  DAY_MS,
  daysBetween,
  formatDayShort,
  formatMoney,
  nextChargeTs,
  startOfToday,
  toDay,
  type Currency,
  type SubscriptionPeriod,
} from '@minty/shared';
import {
  subscriptionCharges,
  subscriptions,
  users,
  type Db,
  type SubscriptionRow,
  type UserRow,
} from '@minty/shared/schema';

function whenPhrase(daysUntil: number): string {
  if (daysUntil <= 1) return 'Завтра';
  if (daysUntil === 2) return 'Послезавтра';
  return `Через ${daysUntil} дн.`;
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export async function runSchedulerTick(db: Db, bot: Bot, now = Date.now()): Promise<void> {
  const allUsers = await db.select().from(users);
  if (allUsers.length === 0) return;

  const allSubs = await db.select().from(subscriptions);
  const subsByUser = new Map<number, SubscriptionRow[]>();
  for (const sub of allSubs) {
    const list = subsByUser.get(sub.userId) ?? [];
    list.push(sub);
    subsByUser.set(sub.userId, list);
  }

  for (const user of allUsers) {
    const subs = subsByUser.get(user.id);
    if (!subs || subs.length === 0) continue;
    try {
      await processUser(db, bot, user, subs, now);
    } catch (err) {
      console.error(`Ошибка обработки пользователя ${user.telegramId}:`, err);
    }
  }
}

async function processUser(
  db: Db,
  bot: Bot,
  user: UserRow,
  subs: SubscriptionRow[],
  now: number,
) {
  const timeZone = user.timezone;
  const today = startOfToday(timeZone, now);

  for (const sub of subs) {
    const period = sub.period as SubscriptionPeriod;
    const currency = sub.currency as Currency;
    const next = sub.nextChargeAt.getTime();

    // 1) Напоминание «за N дней» до списания.
    const remindStart = next - sub.remindDays * DAY_MS;
    if (sub.remindDays > 0 && today >= remindStart && today < next && sub.lastNotifiedAt?.getTime() !== next) {
      const daysUntil = Math.max(daysBetween(today, next), 1);
      await send(
        bot,
        user.telegramId,
        `🔔 ${whenPhrase(daysUntil)} спишется «${sub.name}» — ${formatMoney(sub.amount, currency)} ` +
          `(${formatDayShort(toDay(next, timeZone))}).`,
      );
      await db
        .update(subscriptions)
        .set({ lastNotifiedAt: new Date(next), updatedAt: new Date() })
        .where(eq(subscriptions.id, sub.id));
    }

    // 2) Наступившие списания: пишем в историю и сдвигаем дату.
    let chargeTs = sub.nextChargeAt.getTime();
    let guard = 0;
    while (chargeTs <= today && guard++ < 60) {
      const prev = await db
        .select()
        .from(subscriptionCharges)
        .where(eq(subscriptionCharges.subscriptionId, sub.id))
        .orderBy(desc(subscriptionCharges.chargedAt))
        .limit(1)
        .get();
      const priceIncreased = prev ? sub.amount > prev.amount : false;

      try {
        await db.insert(subscriptionCharges).values({
          subscriptionId: sub.id,
          amount: sub.amount,
          currency: sub.currency,
          chargedAt: new Date(chargeTs),
          priceIncreased,
        });
      } catch (err) {
        // Списание на эту дату уже записано (повторный тик посреди обработки) — идём дальше.
        if (!isUniqueViolation(err)) throw err;
      }

      const newNext = nextChargeTs(chargeTs, period, timeZone);
      await db
        .update(subscriptions)
        .set({ nextChargeAt: new Date(newNext), updatedAt: new Date() })
        .where(eq(subscriptions.id, sub.id));

      const lines = [
        `💸 Списание: «${sub.name}» — ${formatMoney(sub.amount, currency)}.`,
        `Следующее: ${formatDayShort(toDay(newNext, timeZone))}.`,
      ];
      if (priceIncreased && prev) {
        lines.push(`⚠️ Подорожало: было ${formatMoney(prev.amount, currency)} → стало ${formatMoney(sub.amount, currency)}.`);
      }
      await send(bot, user.telegramId, lines.join('\n'));

      chargeTs = newNext;
    }
  }
}

async function send(bot: Bot, telegramId: number, text: string) {
  try {
    const sent = await bot.api.sendMessage(telegramId, text);
    console.log(`[scheduler] отправлено ${telegramId} (message_id ${sent.message_id}): ${text.split('\n')[0]}`);
  } catch (err) {
    console.error(`[scheduler] не удалось отправить ${telegramId}:`, err);
  }
}
