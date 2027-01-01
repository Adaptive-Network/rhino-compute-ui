CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"definition_id" uuid NOT NULL,
	"parent_id" uuid,
	"author_id" text NOT NULL,
	"text" text NOT NULL,
	"node_ids" text[] DEFAULT '{}' NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "presence" (
	"definition_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"session_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"node_ids" text[] DEFAULT '{}' NOT NULL,
	"cursor" jsonb,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "presence_definition_id_user_id_pk" PRIMARY KEY("definition_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "presence" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_definition_id_definitions_id_fk" FOREIGN KEY ("definition_id") REFERENCES "public"."definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_id_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presence" ADD CONSTRAINT "presence_definition_id_definitions_id_fk" FOREIGN KEY ("definition_id") REFERENCES "public"."definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presence" ADD CONSTRAINT "presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comments_definition_id_created_at_index" ON "comments" USING btree ("definition_id","created_at");--> statement-breakpoint
CREATE POLICY "readable" ON "comments" AS PERMISSIVE FOR SELECT TO "app_user" USING ("comments"."definition_id" in (select "id" from "definitions" where "learner_id" is not null));--> statement-breakpoint
CREATE POLICY "author" ON "comments" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK ("comments"."author_id" = (select current_setting('app.user_id', true)) and "comments"."definition_id" in (select "id" from "definitions" where "learner_id" is not null));--> statement-breakpoint
CREATE POLICY "resolve" ON "comments" AS PERMISSIVE FOR UPDATE TO "app_user" USING ("comments"."definition_id" in (select "id" from "definitions" where "learner_id" is not null)) WITH CHECK ("comments"."definition_id" in (select "id" from "definitions" where "learner_id" is not null));--> statement-breakpoint
CREATE POLICY "author deletes" ON "comments" AS PERMISSIVE FOR DELETE TO "app_user" USING ("comments"."author_id" = (select current_setting('app.user_id', true)) and "comments"."definition_id" in (select "id" from "definitions" where "learner_id" is not null));--> statement-breakpoint
CREATE POLICY "own" ON "presence" AS PERMISSIVE FOR ALL TO "app_user" USING ("presence"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("presence"."user_id" = (select current_setting('app.user_id', true)) and "presence"."definition_id" in (select "id" from "definitions" where "learner_id" is not null));--> statement-breakpoint
CREATE POLICY "readable" ON "presence" AS PERMISSIVE FOR SELECT TO "app_user" USING ("presence"."definition_id" in (select "id" from "definitions" where "learner_id" is not null));--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "comments" TO "app_user";--> statement-breakpoint
-- Not the text or the author.
GRANT UPDATE ("resolved_at", "updated_at") ON "comments" TO "app_user";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "presence" TO "app_user";
