CREATE TABLE `aiCoachUsage` (
	`id` int AUTO_INCREMENT NOT NULL,
	`day` date NOT NULL,
	`coachId` int NOT NULL,
	`kind` enum('program','summary') NOT NULL,
	`requests` int NOT NULL DEFAULT 0,
	CONSTRAINT `aiCoachUsage_id` PRIMARY KEY(`id`),
	CONSTRAINT `aiCoachUsage_day_coach_kind` UNIQUE(`day`,`coachId`,`kind`)
);
