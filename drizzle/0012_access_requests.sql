CREATE TABLE `accessRequests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(160) NOT NULL,
	`email` varchar(320) NOT NULL,
	`whatsappNumber` varchar(20),
	`coachingType` varchar(60) NOT NULL,
	`clientCount` varchar(30) NOT NULL,
	`status` enum('new','invited','dismissed') NOT NULL DEFAULT 'new',
	`inviteCode` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `accessRequests_id` PRIMARY KEY(`id`),
	CONSTRAINT `accessRequests_email_unique` UNIQUE(`email`)
);
