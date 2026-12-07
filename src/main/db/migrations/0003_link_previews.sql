CREATE TABLE `link_previews` (
	`url` text PRIMARY KEY NOT NULL,
	`title` text,
	`description` text,
	`image_url` text,
	`icon_url` text,
	`fetched_at` integer NOT NULL
);
