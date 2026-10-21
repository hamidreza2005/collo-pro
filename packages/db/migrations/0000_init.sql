CREATE TABLE `cards` (
	`id` text PRIMARY KEY NOT NULL,
	`phrase` text COLLATE NOCASE NOT NULL,
	`part_of_speech` text,
	`skeleton` text,
	`definition` text NOT NULL,
	`collocations` text,
	`cloze_sentence` text NOT NULL,
	`cloze_hint` text,
	`ielts_topic` text NOT NULL,
	`speaking_prompt` text NOT NULL,
	`repetition_count` integer DEFAULT 0 NOT NULL,
	`interval_days` integer DEFAULT 0 NOT NULL,
	`ease_factor` real DEFAULT 2.5 NOT NULL,
	`next_review_date` text NOT NULL,
	`last_reviewed_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cards_phrase_unique` ON `cards` (`phrase`);--> statement-breakpoint
CREATE INDEX `idx_cards_review_date` ON `cards` (`next_review_date`);--> statement-breakpoint
CREATE INDEX `idx_cards_topic` ON `cards` (`ielts_topic`);