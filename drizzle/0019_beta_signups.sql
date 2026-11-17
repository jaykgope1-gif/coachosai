CREATE TABLE `betaSignups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`name` varchar(160),
	`consentVersion` varchar(40) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `betaSignups_id` PRIMARY KEY(`id`),
	CONSTRAINT `betaSignups_email_unique` UNIQUE(`email`)
);
