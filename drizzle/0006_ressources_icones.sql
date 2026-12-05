ALTER TABLE "resource" ADD COLUMN "item_icon" text;--> statement-breakpoint
ALTER TABLE "resource" ADD COLUMN "item_quality" smallint;--> statement-breakpoint
ALTER TABLE "resource" ADD CONSTRAINT "resource_item_icon_ck" CHECK ("resource"."item_icon" is null or "resource"."item_icon" ~ '^[a-z0-9_-]{1,80}$');--> statement-breakpoint
ALTER TABLE "resource" ADD CONSTRAINT "resource_item_quality_ck" CHECK ("resource"."item_quality" is null or "resource"."item_quality" between 0 and 7);