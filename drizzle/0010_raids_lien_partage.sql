ALTER TABLE "raid_event" ADD COLUMN "share_code" text;--> statement-breakpoint
UPDATE "raid_event" SET "share_code" = substr(md5(random()::text || "id"::text), 1, 8) WHERE "share_code" IS NULL;--> statement-breakpoint
ALTER TABLE "raid_event" ALTER COLUMN "share_code" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "raid_event_share_code_uq" ON "raid_event" USING btree ("share_code");
