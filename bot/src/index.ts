// Точка входа бота Minty: /start с кнопкой открытия Mini App, long polling,
// планировщик напоминаний/списаний подписок (этап 3).
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { Bot, InlineKeyboard } from 'grammy';
import { startScheduler } from './scheduler';

// Секреты проекта хранятся в server/.env (см. server/.env.example).
config({ path: fileURLToPath(new URL('../../server/.env', import.meta.url)) });

const { BOT_TOKEN: token, WEBAPP_URL: webappUrl } = process.env;

if (!token) throw new Error('BOT_TOKEN не задан (server/.env)');
if (!webappUrl) {
  throw new Error('WEBAPP_URL не задан (server/.env) — укажите HTTPS-URL Mini App (туннель на localhost:5173)');
}

const bot = new Bot(token);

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

bot.start().catch((err) => {
  console.error('Не удалось запустить бота:', err);
  process.exit(1);
});

console.log('Бот Minty запущен в режиме long polling');

startScheduler(bot);

const stop = () => {
  void bot.stop();
  process.exit(0);
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
