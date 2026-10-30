CREATE TABLE `bodyweightLogs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`loggedOn` date NOT NULL,
	`weightKg` decimal(5,1) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `bodyweightLogs_id` PRIMARY KEY(`id`),
	CONSTRAINT `bodyweightLogs_client_day` UNIQUE(`clientId`,`loggedOn`)
);
--> statement-breakpoint
CREATE TABLE `liftLogs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`loggedOn` date NOT NULL,
	`exercise` varchar(80) NOT NULL,
	`sets` int NOT NULL,
	`reps` int NOT NULL,
	`weightKg` decimal(5,1) NOT NULL,
	`note` varchar(200),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `liftLogs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `liftLogs_client_day` ON `liftLogs` (`clientId`,`loggedOn`);