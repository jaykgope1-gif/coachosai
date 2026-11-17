CREATE TABLE `checkInForms` (
	`coachId` int NOT NULL,
	`questions` json NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `checkInForms_coachId` PRIMARY KEY(`coachId`)
);
