CREATE TYPE "public"."resource_category" AS ENUM('flask', 'elixir', 'potion', 'food', 'scroll', 'reagent', 'other');--> statement-breakpoint
CREATE TABLE "resource" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" "resource_category" NOT NULL,
	"name" text NOT NULL,
	"item_id" integer,
	"note" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resource_item_id_ck" CHECK ("resource"."item_id" is null or "resource"."item_id" > 0)
);
--> statement-breakpoint
ALTER TABLE "resource" ADD CONSTRAINT "resource_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resource_category_idx" ON "resource" USING btree ("category","sort_order");