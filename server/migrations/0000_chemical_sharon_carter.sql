CREATE TABLE `exchange_rate_override` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`from` text NOT NULL,
	`value` real NOT NULL,
	`setAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_rate_override_from_key` ON `exchange_rate_override` (`from`);--> statement-breakpoint
CREATE TABLE `exchange_rate` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`from` text NOT NULL,
	`date` text NOT NULL,
	`value` real NOT NULL,
	`loadedAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_rate_from_date_key` ON `exchange_rate` (`from`,`date`);--> statement-breakpoint
CREATE TABLE `gamification_event` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`type` text NOT NULL,
	`xp` integer NOT NULL,
	`createdAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `gamification_event_userId_createdAt_idx` ON `gamification_event` (`userId`,`createdAt`);--> statement-breakpoint
CREATE TABLE `goals_deposit` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`goalId` integer NOT NULL,
	`amount` integer NOT NULL,
	`createdAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL,
	FOREIGN KEY (`goalId`) REFERENCES `goals_goal`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `goals_deposit_goalId_idx` ON `goals_deposit` (`goalId`);--> statement-breakpoint
CREATE TABLE `goals_goal` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`name` text NOT NULL,
	`icon` text DEFAULT '🎯' NOT NULL,
	`amount` integer NOT NULL,
	`currency` text DEFAULT 'RUB' NOT NULL,
	`deadline` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`closedAt` integer,
	`createdAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL,
	`updatedAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `goals_goal_userId_idx` ON `goals_goal` (`userId`);--> statement-breakpoint
CREATE TABLE `subscriptions_charge` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`subscriptionId` integer NOT NULL,
	`amount` integer NOT NULL,
	`currency` text DEFAULT 'RUB' NOT NULL,
	`chargedAt` integer NOT NULL,
	`priceIncreased` integer DEFAULT false NOT NULL,
	`createdAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL,
	FOREIGN KEY (`subscriptionId`) REFERENCES `subscriptions_subscription`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptions_charge_subscriptionId_chargedAt_key` ON `subscriptions_charge` (`subscriptionId`,`chargedAt`);--> statement-breakpoint
CREATE INDEX `subscriptions_charge_chargedAt_idx` ON `subscriptions_charge` (`chargedAt`);--> statement-breakpoint
CREATE TABLE `subscriptions_subscription` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text DEFAULT 'RUB' NOT NULL,
	`period` text DEFAULT 'monthly' NOT NULL,
	`nextChargeAt` integer NOT NULL,
	`remindDays` integer DEFAULT 1 NOT NULL,
	`lastNotifiedAt` integer,
	`createdAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL,
	`updatedAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `subscriptions_subscription_userId_idx` ON `subscriptions_subscription` (`userId`);--> statement-breakpoint
CREATE TABLE `User` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`telegramId` integer NOT NULL,
	`username` text,
	`firstName` text NOT NULL,
	`lastName` text,
	`currency` text DEFAULT 'RUB' NOT NULL,
	`timezone` text DEFAULT 'Europe/Moscow' NOT NULL,
	`createdAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL,
	`updatedAt` integer DEFAULT (CAST(strftime('%s', 'now') AS INTEGER) * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `User_telegramId_key` ON `User` (`telegramId`);