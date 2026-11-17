CREATE TABLE `attentionActions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`coachId` int NOT NULL,
	`clientId` int NOT NULL,
	`weekStart` date NOT NULL,
	`outcome` enum('done','snoozed','dismissed') NOT NULL,
	`note` varchar(500),
	`signals` varchar(500) NOT NULL DEFAULT '',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `attentionActions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `attentionActions_coach_week` ON `attentionActions` (`coachId`,`weekStart`);--> statement-breakpoint
CREATE INDEX `attentionActions_client` ON `attentionActions` (`clientId`,`createdAt`);