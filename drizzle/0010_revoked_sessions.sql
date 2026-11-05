CREATE TABLE `revokedSessions` (
	`sid` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	CONSTRAINT `revokedSessions_sid` PRIMARY KEY(`sid`)
);
