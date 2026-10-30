CREATE TABLE `aiUsage` (
	`id` int AUTO_INCREMENT NOT NULL,
	`day` date NOT NULL,
	`kind` enum('program','summary') NOT NULL,
	`calls` int NOT NULL DEFAULT 0,
	`failures` int NOT NULL DEFAULT 0,
	`inputTokens` int NOT NULL DEFAULT 0,
	`outputTokens` int NOT NULL DEFAULT 0,
	CONSTRAINT `aiUsage_id` PRIMARY KEY(`id`),
	CONSTRAINT `aiUsage_day_kind` UNIQUE(`day`,`kind`)
);
