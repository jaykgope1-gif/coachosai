CREATE TABLE `betaInvites` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`label` varchar(160) NOT NULL,
	`maxUses` int NOT NULL DEFAULT 1,
	`uses` int NOT NULL DEFAULT 0,
	`expiresAt` timestamp,
	`revokedAt` timestamp,
	`lastUsedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `betaInvites_id` PRIMARY KEY(`id`),
	CONSTRAINT `betaInvites_code_unique` UNIQUE(`code`)
);
