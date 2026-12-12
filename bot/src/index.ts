// Бот Minty: /start с кнопкой открытия Mini App (webhook на Cloudflare Worker)
// и тик планировщика напоминаний/списаний (Cron Trigger).
import { Bot, InlineKeyboard } from 'grammy';

export interface BotEnv {
  BOT_TOKEN: string;
  WEBAPP_URL: string;
}

export function createBot(env: BotEnv): Bot {
  const { BOT_TOKEN: token, WEBAPP_URL: webappUrl } = env;
  if (!token) throw new Error('BOT_TOKEN не задан в окружении Worker');
  if (!webappUrl) throw new Error('WEBAPP_URL не задан в окружении Worker');

  const bot = new Bot(token, { client: { timeoutSeconds: 10 } });

  bot.command('start', async (ctx) => {
    const keyboard = new InlineKeyboard().webApp('Открыть Minty', webappUrl);
    await ctx.reply(
      'Привет! Это Minty — трекер подписок и целей накопления.\n\n' +
        'Следите за списаниями, копите на цели и смотрите статистику — всё в одном месте.',
      { reply_markup: keyboard },
    );
  });

  bot.catch((err) => {
    console.error('Ошибка обработки сообщения:', err);
  });

  return bot;
}

let cachedBot: Promise<Bot> | null = null;
let cachedToken = '';

/** Бот с инициализированным botInfo для webhook (getMe вызывается раз на изолят Worker). */
export function getBot(env: BotEnv): Promise<Bot> {
  if (!cachedBot || cachedToken !== env.BOT_TOKEN) {
    cachedToken = env.BOT_TOKEN;
    cachedBot = (async () => {
      const bot = createBot(env);
      await bot.init();
      return bot;
    })();
    cachedBot.catch(() => {
      cachedBot = null;
    });
  }
  return cachedBot;
}

export { runSchedulerTick } from './scheduler';
