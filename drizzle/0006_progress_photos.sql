CREATE TABLE `progressPhotos` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`storageKey` varchar(200) NOT NULL,
	`thumbKey` varchar(200) NOT NULL,
	`takenOn` date NOT NULL,
	`pose` enum('front','side','back','other'),
	`width` int NOT NULL,
	`height` int NOT NULL,
	`bytes` int NOT NULL,
	`consentAt` timestamp NOT NULL,
	`consentVersion` varchar(40) NOT NULL,
	`uploadedAt` timestamp NOT NULL DEFAULT (now()),
	`deleteRequestedAt` timestamp,
	CONSTRAINT `progressPhotos_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `progressPhotos_client_day` ON `progressPhotos` (`clientId`,`takenOn`);