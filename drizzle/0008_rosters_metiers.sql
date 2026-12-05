CREATE TABLE "profession" (
	"user_id" text NOT NULL,
	"slug" text NOT NULL,
	"skill" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profession_user_id_slug_pk" PRIMARY KEY("user_id","slug"),
	CONSTRAINT "profession_skill_ck" CHECK ("profession"."skill" is null or "profession"."skill" between 1 and 300)
);
--> statement-breakpoint
CREATE TABLE "roster_member" (
	"user_id" text NOT NULL,
	"size" smallint NOT NULL,
	"assigned_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roster_member_user_id_size_pk" PRIMARY KEY("user_id","size"),
	CONSTRAINT "roster_member_size_ck" CHECK ("roster_member"."size" in (10, 20, 40))
);
--> statement-breakpoint
ALTER TABLE "profession" ADD CONSTRAINT "profession_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_member" ADD CONSTRAINT "roster_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_member" ADD CONSTRAINT "roster_member_assigned_by_user_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "roster_member_size_idx" ON "roster_member" USING btree ("size");