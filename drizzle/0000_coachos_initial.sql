CREATE TABLE `checkIns` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`submittedAt` timestamp NOT NULL DEFAULT (now()),
	`answers` json NOT NULL,
	`summary` text NOT NULL,
	`flag` enum('ok','attention') NOT NULL DEFAULT 'ok',
	`flagReason` text NOT NULL,
	`source` enum('sample','form') NOT NULL DEFAULT 'sample',
	`isRead` boolean NOT NULL DEFAULT false,
	CONSTRAINT `checkIns_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`coachId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`email` varchar(320) NOT NULL,
	`goal` varchar(160) NOT NULL,
	`experienceLevel` varchar(40) NOT NULL,
	`daysPerWeek` int NOT NULL,
	`equipment` varchar(255) NOT NULL,
	`injuriesNotes` text NOT NULL,
	`focusLift` varchar(80) NOT NULL,
	`startWeightKg` int NOT NULL,
	`currentWeightKg` int NOT NULL,
	`sessionsPlanned` int NOT NULL,
	`sessionsCompleted` int NOT NULL,
	`missedCheckIns` int NOT NULL DEFAULT 0,
	`progress` json NOT NULL,
	`checkInToken` varchar(64) NOT NULL,
	`startedOn` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clients_id` PRIMARY KEY(`id`),
	CONSTRAINT `clients_checkInToken_unique` UNIQUE(`checkInToken`)
);
--> statement-breakpoint
CREATE TABLE `coachNotes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`body` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `coachNotes_id` PRIMARY KEY(`id`),
	CONSTRAINT `coachNotes_clientId_unique` UNIQUE(`clientId`)
);
--> statement-breakpoint
CREATE TABLE `coaches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`name` varchar(160) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `coaches_id` PRIMARY KEY(`id`),
	CONSTRAINT `coaches_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `programs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`title` varchar(200) NOT NULL,
	`summary` text NOT NULL,
	`coachNotes` text NOT NULL,
	`days` json NOT NULL,
	`status` enum('draft','assigned') NOT NULL DEFAULT 'draft',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `programs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workoutSessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`performedAt` timestamp NOT NULL,
	`name` varchar(160) NOT NULL,
	`focus` varchar(120) NOT NULL,
	`volumeKg` int NOT NULL DEFAULT 0,
	`status` enum('completed','missed') NOT NULL DEFAULT 'completed',
	CONSTRAINT `workoutSessions_id` PRIMARY KEY(`id`)
);
