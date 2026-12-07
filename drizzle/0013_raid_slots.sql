CREATE TABLE "raid_slot" (
	"event_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"class_slug" text NOT NULL,
	"role" "combat_role" NOT NULL,
	"player_name" text,
	"character_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "raid_slot_event_id_position_pk" PRIMARY KEY("event_id","position"),
	CONSTRAINT "raid_slot_position_ck" CHECK ("raid_slot"."position" between 1 and 40),
	CONSTRAINT "raid_slot_player_name_ck" CHECK ("raid_slot"."player_name" is null or char_length("raid_slot"."player_name") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "raid_slot" ADD CONSTRAINT "raid_slot_event_id_raid_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."raid_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raid_slot" ADD CONSTRAINT "raid_slot_character_id_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."character"("id") ON DELETE set null ON UPDATE no action;