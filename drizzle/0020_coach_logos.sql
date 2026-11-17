CREATE TABLE `coachLogos` (
	`coachId` int NOT NULL,
	`image` mediumblob NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `coachLogos_coachId` PRIMARY KEY(`coachId`)
);
