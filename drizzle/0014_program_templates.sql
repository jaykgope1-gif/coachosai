CREATE TABLE `programTemplates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`coachId` int NOT NULL,
	`name` varchar(120) NOT NULL,
	`title` varchar(200) NOT NULL,
	`summary` text NOT NULL,
	`coachNotes` text NOT NULL,
	`days` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `programTemplates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `programTemplates_coach` ON `programTemplates` (`coachId`);