CREATE TABLE `activityLog` (
	`id` int AUTO_INCREMENT NOT NULL,
	`at` timestamp NOT NULL DEFAULT (now()),
	`coachId` int,
	`event` varchar(40) NOT NULL,
	`ip` varchar(64),
	`device` varchar(60),
	`detail` varchar(255) NOT NULL DEFAULT '',
	CONSTRAINT `activityLog_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `activityLog_at_idx` ON `activityLog` (`at`);--> statement-breakpoint
CREATE INDEX `activityLog_coach_idx` ON `activityLog` (`coachId`);