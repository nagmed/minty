// Планировщик модуля «Подписки»: живёт в боте (AGENTS.md), читает SQLite через Prisma.
// Каждую минуту, в дневной сетке часового пояса пользователя:
//   1. напоминание «за N дней» до списания (и срабатывает один раз на дату);
//   2. наступившие списания: запись в историю, сдвиг nextChargeAt, сообщение в чат
//      (с детектором подорожаний; catch-up — если бот не работал несколько дней).
import { Prisma, PrismaClient } from '@prisma/client';
import type { Bot } from 'grammy';
import { schedule } from 'node-cron';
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

function whenPhrase(daysUntil: number): string {
  if (daysUntil <= 1) return 'Завтра';
  if (daysUntil === 2) return 'Послезавтра';
  return `Через ${daysUntil} дн.`;
}

export function startScheduler(bot: Bot) {
  const prisma = new PrismaClient();
  let running = false;

  const tick = async () => {
    if (running) return; // тик длиннее минуты — не запускать параллельно
    running = true;
    try {
      await runTick(bot, prisma);
    } catch (err) {
      console.error('Ошибка планировщика подписок:', err);
    } finally {
      running = false;
    }
  };

  schedule('* * * * *', () => void tick());
  console.log('Планировщик подписок запущен (проверка каждую минуту)');
  void tick(); // catch-up сразу при старте
}

async function runTick(bot: Bot, prisma: PrismaClient) {
  const users = await prisma.user.findMany();
  for (const user of users) {
    try {
      await processUser(bot, prisma, user.id, user.telegramId, user.timezone);
    } catch (err) {
      console.error(`Ошибка обработки пользователя ${user.telegramId}:`, err);
    }
  }
}

async function processUser(
  bot: Bot,
  prisma: PrismaClient,
  userId: number,
  telegramId: bigint,
  timeZone: string,
) {
  const today = startOfToday(timeZone);
  const subs = await prisma.subscription.findMany({ where: { userId } });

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
        telegramId,
        `🔔 ${whenPhrase(daysUntil)} спишется «${sub.name}» — ${formatMoney(sub.amount, currency)} ` +
          `(${formatDayShort(toDay(next, timeZone))}).`,
      );
      await prisma.subscription.update({
        where: { id: sub.id },
        data: { lastNotifiedAt: sub.nextChargeAt },
      });
    }

    // 2) Наступившие списания: пишем в историю и сдвигаем дату.
    let chargeTs = sub.nextChargeAt.getTime();
    let guard = 0;
    while (chargeTs <= today && guard++ < 60) {
      const prev = await prisma.subscriptionCharge.findFirst({
        where: { subscriptionId: sub.id },
        orderBy: { chargedAt: 'desc' },
      });
      const priceIncreased = prev ? sub.amount > prev.amount : false;

      try {
        await prisma.subscriptionCharge.create({
          data: {
            subscriptionId: sub.id,
            amount: sub.amount,
            currency: sub.currency,
            chargedAt: new Date(chargeTs),
            priceIncreased,
          },
        });
      } catch (err) {
        // Спиcание на эту дату уже записано (рестарт посреди обработки) — идём дальше.
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
      }

      const newNext = nextChargeTs(chargeTs, period, timeZone);
      await prisma.subscription.update({
        where: { id: sub.id },
        data: { nextChargeAt: new Date(newNext) },
      });

      const lines = [
        `💸 Списание: «${sub.name}» — ${formatMoney(sub.amount, currency)}.`,
        `Следующее: ${formatDayShort(toDay(newNext, timeZone))}.`,
      ];
      if (priceIncreased && prev) {
        lines.push(`⚠️ Подорожало: было ${formatMoney(prev.amount, currency)} → стало ${formatMoney(sub.amount, currency)}.`);
      }
      await send(bot, telegramId, lines.join('\n'));

      chargeTs = newNext;
    }
  }
}

async function send(bot: Bot, telegramId: bigint, text: string) {
  try {
    const sent = await bot.api.sendMessage(Number(telegramId), text);
    console.log(`[scheduler] отправлено ${telegramId} (message_id ${sent.message_id}): ${text.split('\n')[0]}`);
  } catch (err) {
    console.error(`[scheduler] не удалось отправить ${telegramId}:`, err);
  }
}
