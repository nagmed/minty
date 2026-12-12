import { relations, sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';

const nowMs = sql`(CAST(strftime('%s', 'now') AS INTEGER) * 1000)`;

export const users = sqliteTable('User', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  telegramId: integer('telegramId').notNull(),
  username: text('username'),
  firstName: text('firstName').notNull(),
  lastName: text('lastName'),
  currency: text('currency').notNull().default('RUB'),
  timezone: text('timezone').notNull().default('Europe/Moscow'),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
}, (t) => [
  uniqueIndex('User_telegramId_key').on(t.telegramId),
]);

export const subscriptions = sqliteTable('subscriptions_subscription', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  category: text('category').notNull(),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull().default('RUB'),
  period: text('period').notNull().default('monthly'),
  nextChargeAt: integer('nextChargeAt', { mode: 'timestamp_ms' }).notNull(),
  remindDays: integer('remindDays').notNull().default(1),
  lastNotifiedAt: integer('lastNotifiedAt', { mode: 'timestamp_ms' }),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
}, (t) => [
  index('subscriptions_subscription_userId_idx').on(t.userId),
]);

export const subscriptionCharges = sqliteTable('subscriptions_charge', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  subscriptionId: integer('subscriptionId').notNull().references(() => subscriptions.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull().default('RUB'),
  chargedAt: integer('chargedAt', { mode: 'timestamp_ms' }).notNull(),
  priceIncreased: integer('priceIncreased', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
}, (t) => [
  uniqueIndex('subscriptions_charge_subscriptionId_chargedAt_key').on(t.subscriptionId, t.chargedAt),
  index('subscriptions_charge_chargedAt_idx').on(t.chargedAt),
]);

export const goals = sqliteTable('goals_goal', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  icon: text('icon').notNull().default('🎯'),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull().default('RUB'),
  deadline: integer('deadline', { mode: 'timestamp_ms' }),
  status: text('status').notNull().default('active'),
  closedAt: integer('closedAt', { mode: 'timestamp_ms' }),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
}, (t) => [
  index('goals_goal_userId_idx').on(t.userId),
]);

export const goalDeposits = sqliteTable('goals_deposit', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  goalId: integer('goalId').notNull().references(() => goals.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
}, (t) => [
  index('goals_deposit_goalId_idx').on(t.goalId),
]);

export const gamificationEvents = sqliteTable('gamification_event', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  xp: integer('xp').notNull(),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
}, (t) => [
  index('gamification_event_userId_createdAt_idx').on(t.userId, t.createdAt),
]);

export const exchangeRates = sqliteTable('exchange_rate', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  from: text('from').notNull(),
  date: text('date').notNull(),
  value: real('value').notNull(),
  loadedAt: integer('loadedAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
}, (t) => [
  uniqueIndex('exchange_rate_from_date_key').on(t.from, t.date),
]);

export const exchangeRateOverrides = sqliteTable('exchange_rate_override', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  from: text('from').notNull(),
  value: real('value').notNull(),
  setAt: integer('setAt', { mode: 'timestamp_ms' }).notNull().default(nowMs),
}, (t) => [
  uniqueIndex('exchange_rate_override_from_key').on(t.from),
]);

export const usersRelations = relations(users, ({ many }) => ({
  subscriptions: many(subscriptions),
  goals: many(goals),
  xpEvents: many(gamificationEvents),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one, many }) => ({
  user: one(users, { fields: [subscriptions.userId], references: [users.id] }),
  charges: many(subscriptionCharges),
}));

export const subscriptionChargesRelations = relations(subscriptionCharges, ({ one }) => ({
  subscription: one(subscriptions, { fields: [subscriptionCharges.subscriptionId], references: [subscriptions.id] }),
}));

export const goalsRelations = relations(goals, ({ one, many }) => ({
  user: one(users, { fields: [goals.userId], references: [users.id] }),
  deposits: many(goalDeposits),
}));

export const goalDepositsRelations = relations(goalDeposits, ({ one }) => ({
  goal: one(goals, { fields: [goalDeposits.goalId], references: [goals.id] }),
}));

export const gamificationEventsRelations = relations(gamificationEvents, ({ one }) => ({
  user: one(users, { fields: [gamificationEvents.userId], references: [users.id] }),
}));

const schema = {
  users,
  subscriptions,
  subscriptionCharges,
  goals,
  goalDeposits,
  gamificationEvents,
  exchangeRates,
  exchangeRateOverrides,
  usersRelations,
  subscriptionsRelations,
  subscriptionChargesRelations,
  goalsRelations,
  goalDepositsRelations,
  gamificationEventsRelations,
};

export type Db = DrizzleD1Database<typeof schema>;

export function createDb(d1: D1Database): Db {
  return drizzle(d1, { schema });
}

export type UserRow = typeof users.$inferSelect;
export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type SubscriptionChargeRow = typeof subscriptionCharges.$inferSelect;
export type GoalRow = typeof goals.$inferSelect;
export type GoalDepositRow = typeof goalDeposits.$inferSelect;
export type ExchangeRateRow = typeof exchangeRates.$inferSelect;
export type ExchangeRateOverrideRow = typeof exchangeRateOverrides.$inferSelect;
