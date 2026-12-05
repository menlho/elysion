DROP INDEX "resource_category_idx";--> statement-breakpoint
ALTER TABLE "resource" ADD COLUMN "item_class" smallint;--> statement-breakpoint
ALTER TABLE "resource" ADD COLUMN "item_subclass" smallint;--> statement-breakpoint
ALTER TABLE "resource" ADD COLUMN "class_name_fr" text;--> statement-breakpoint
ALTER TABLE "resource" ADD COLUMN "class_name_en" text;--> statement-breakpoint
ALTER TABLE "resource" ADD COLUMN "subclass_name_fr" text;--> statement-breakpoint
ALTER TABLE "resource" ADD COLUMN "subclass_name_en" text;--> statement-breakpoint
CREATE INDEX "resource_category_idx" ON "resource" USING btree ("item_class","item_subclass");--> statement-breakpoint
ALTER TABLE "resource" DROP COLUMN "category";--> statement-breakpoint
ALTER TABLE "resource" ADD CONSTRAINT "resource_item_class_ck" CHECK (num_nulls("resource"."item_class", "resource"."item_subclass", "resource"."class_name_fr", "resource"."class_name_en", "resource"."subclass_name_fr", "resource"."subclass_name_en") in (0, 6));--> statement-breakpoint
DROP TYPE "public"."resource_category";