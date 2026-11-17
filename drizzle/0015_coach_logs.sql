ALTER TABLE `bodyweightLogs` ADD `enteredBy` enum('client','coach') DEFAULT 'client' NOT NULL;--> statement-breakpoint
ALTER TABLE `liftLogs` ADD `enteredBy` enum('client','coach') DEFAULT 'client' NOT NULL;--> statement-breakpoint
ALTER TABLE `workoutSessions` ADD `source` enum('sample','coach') DEFAULT 'sample' NOT NULL;--> statement-breakpoint
ALTER TABLE `workoutSessions` ADD `programDayId` varchar(64);--> statement-breakpoint
ALTER TABLE `workoutSessions` ADD `note` varchar(300);