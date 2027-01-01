CREATE TABLE "chapters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chapters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"chapter_id" uuid,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lessons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "steps" DROP CONSTRAINT "steps_course_id_courses_id_fk";
--> statement-breakpoint
DROP INDEX "steps_course_id_position_index";--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "daily_runs" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "progress" ADD COLUMN "active_seconds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "progress" ADD COLUMN "active_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "steps" ADD COLUMN "lesson_id" uuid;--> statement-breakpoint
-- What was a lesson is a step now, so each gets a lesson of its own with the same title.
UPDATE "steps" SET "lesson_id" = gen_random_uuid();--> statement-breakpoint
INSERT INTO "lessons" ("id", "course_id", "position", "title", "created_at") SELECT "lesson_id", "course_id", "position", "title", "created_at" FROM "steps";--> statement-breakpoint
UPDATE "steps" SET "position" = 0;--> statement-breakpoint
ALTER TABLE "steps" ALTER COLUMN "lesson_id" SET NOT NULL;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "chapters", "lessons" TO "app_user";--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chapters_course_id_position_index" ON "chapters" USING btree ("course_id","position");--> statement-breakpoint
CREATE INDEX "lessons_course_id_position_index" ON "lessons" USING btree ("course_id","position");--> statement-breakpoint
ALTER TABLE "steps" ADD CONSTRAINT "steps_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "steps_lesson_id_position_index" ON "steps" USING btree ("lesson_id","position");--> statement-breakpoint
CREATE POLICY "own" ON "chapters" AS PERMISSIVE FOR ALL TO "app_user" USING ("chapters"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))))) WITH CHECK ("chapters"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))))));--> statement-breakpoint
CREATE POLICY "readable" ON "chapters" AS PERMISSIVE FOR SELECT TO "app_user" USING ("chapters"."course_id" in (select "id" from "courses" where "is_published"));--> statement-breakpoint
CREATE POLICY "own" ON "lessons" AS PERMISSIVE FOR ALL TO "app_user" USING ("lessons"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))))) WITH CHECK ("lessons"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))))) and ("lessons"."chapter_id" is null or ("lessons"."chapter_id", "lessons"."course_id") in (select "id", "course_id" from "chapters")));--> statement-breakpoint
CREATE POLICY "readable" ON "lessons" AS PERMISSIVE FOR SELECT TO "app_user" USING ("lessons"."course_id" in (select "id" from "courses" where "is_published"));--> statement-breakpoint
ALTER POLICY "own" ON "progress" TO app_user USING ("progress"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("progress"."user_id" = (select current_setting('app.user_id', true)) and "progress"."step_id" in (select "id" from "steps" where "lesson_id" in (select "id" from "lessons" where "course_id" in (select "course_id" from "enrolments" where "user_id" = (select current_setting('app.user_id', true))))));--> statement-breakpoint
ALTER POLICY "taught" ON "progress" TO app_user USING ("progress"."step_id" in (select "id" from "steps" where "lesson_id" in (select "id" from "lessons" where "course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))))))));--> statement-breakpoint
ALTER POLICY "own" ON "steps" TO app_user USING ("steps"."lesson_id" in (select "id" from "lessons" where "course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))))))) WITH CHECK ("steps"."lesson_id" in (select "id" from "lessons" where "course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))))) and ((select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))) or (("steps"."definition_id" is null or "steps"."definition_id" in (select "id" from "definitions" where "workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))))) and ("steps"."solution_id" is null or "steps"."solution_id" in (select "id" from "definitions" where "workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))))))));--> statement-breakpoint
ALTER POLICY "readable" ON "steps" TO app_user USING ("steps"."lesson_id" in (select "id" from "lessons" where "course_id" in (select "id" from "courses" where "is_published")));--> statement-breakpoint
ALTER TABLE "steps" DROP COLUMN "course_id";