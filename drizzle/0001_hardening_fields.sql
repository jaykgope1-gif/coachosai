ALTER TABLE `clients` ADD `isSample` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `programs` ADD `shareToken` varchar(64);--> statement-breakpoint
ALTER TABLE `programs` ADD CONSTRAINT `programs_shareToken_unique` UNIQUE(`shareToken`);