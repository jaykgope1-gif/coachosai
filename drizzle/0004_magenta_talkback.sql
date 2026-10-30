CREATE TABLE `feedback` (
	`id` int AUTO_INCREMENT NOT NULL,
	`coachId` int NOT NULL,
	`page` varchar(255) NOT NULL,
	`message` text NOT NULL,
	`rating` int,
	`device` varchar(400) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `feedback_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `clients` ADD `checkInRevokedAt` timestamp;--> statement-breakpoint
ALTER TABLE `coaches` ADD `isAdmin` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `coaches` ADD `isDemo` boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `coaches` SET `isDemo` = true WHERE LOWER(`email`) = 'coach@coachos.ai';
