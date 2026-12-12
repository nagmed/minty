/**
 * Календарная математика в «дневной сетке» часового пояса.
 * Даты списаний храним как UTC-момент полуночи локального дня в часовом
 * поясе пользователя (zonedDayStart) — тогда форматирование этого момента
 * обратно в его же поясе даёт исходную календарную дату.
 */

/** Календарный день в часовом поясе, YYYY-MM-DD. */
export type DateDay = string;

export const DAY_MS = 86_400_000;

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_NOM = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];
const MONTHS_PREP = [
  'январе', 'феврале', 'марте', 'апреле', 'мае', 'июне',
  'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре',
];

/** Короткие имена дней недели, неделя с понедельника (для шапки календаря). */
export const WEEKDAYS_MON_FIRST = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

export interface DayParts {
  y: number;
  m: number;
  d: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string, withTime: boolean): Intl.DateTimeFormat {
  const key = `${timeZone}|${withTime ? 1 : 0}`;
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(withTime
        ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' as const }
        : {}),
    });
    formatterCache.set(key, fmt);
  }
  return fmt;
}

function readParts(ts: number, timeZone: string, withTime: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of formatter(timeZone, withTime).formatToParts(new Date(ts))) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  return out;
}

/** Календарные части UTC-момента в часовом поясе. */
export function dayParts(ts: number, timeZone: string): DayParts {
  const p = readParts(ts, timeZone, false);
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

/** Смещение пояса: сколько мс добавить к UTC-моменту, чтобы получить локальное время. */
function tzOffset(ts: number, timeZone: string): number {
  const p = readParts(ts, timeZone, true);
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - ts;
}

/** UTC-момент полуночи локального календарного дня в timeZone. */
export function zonedDayStart(y: number, m: number, d: number, timeZone: string): number {
  const guess = Date.UTC(y, m - 1, d);
  const refined = guess - tzOffset(guess, timeZone);
  return guess - tzOffset(refined, timeZone);
}

/** UTC-момент полуночи сегодняшнего дня в timeZone. */
export function startOfToday(timeZone: string, now = Date.now()): number {
  const { y, m, d } = dayParts(now, timeZone);
  return zonedDayStart(y, m, d, timeZone);
}

function clampDay(y: number, m: number, d: number): DayParts {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { y, m, d: Math.min(d, last) };
}

/** Сдвиг на months месяцев с клампом дня (31 янв + 1 мес → 28 фев). */
export function shiftMonths(y: number, m: number, d: number, months: number): DayParts {
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12 + 1;
  return clampDay(ny, nm, d);
}

/** Парсинг YYYY-MM-DD; null, если дата нереальна (2026-02-30). */
export function parseDay(day: DateDay): DayParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const clamped = clampDay(y, m, d);
  if (clamped.m !== m || clamped.d !== d) return null;
  return { y, m, d };
}

/** YYYY-MM-DD из UTC-момента в timeZone. */
export function toDay(ts: number, timeZone: string): DateDay {
  const { y, m, d } = dayParts(ts, timeZone);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** День недели UTC-момента в timeZone: 0=вс … 6=сб. */
export function weekday(ts: number, timeZone: string): number {
  const { y, m, d } = dayParts(ts, timeZone);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** «9 дек» из YYYY-MM-DD. */
export function formatDayShort(day: DateDay): string {
  const p = parseDay(day);
  return p ? `${p.d} ${MONTHS_SHORT[p.m - 1]}` : day;
}

/** Короткое имя месяца по номеру: 12 → «дек». */
export function monthShort(m: number): string {
  return MONTHS_SHORT[m - 1] ?? '';
}

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

/** «15 июня» из YYYY-MM-DD (родительный падеж — для дедлайнов целей). */
export function formatDayGenitive(day: DateDay): string {
  const p = parseDay(day);
  return p ? `${p.d} ${MONTHS_GEN[p.m - 1]}` : day;
}

/** «Декабрь 2026» для заголовка календаря. */
export function formatMonthTitle(y: number, m: number): string {
  return `${MONTHS_NOM[m - 1]} ${y}`;
}

/** Предложный падеж месяца: «декабре». */
export function monthPrepositional(m: number): string {
  return MONTHS_PREP[m - 1] ?? '';
}

/** Сколько полных дней от dayStartA до dayStartB. */
export function daysBetween(fromTs: number, toTs: number): number {
  return Math.round((toTs - fromTs) / DAY_MS);
}
