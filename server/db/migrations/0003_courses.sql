CREATE TABLE "courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"instructor_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "courses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "enrolments" (
	"course_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "enrolments_course_id_user_id_pk" PRIMARY KEY("course_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "enrolments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"definition_id" uuid,
	"components" jsonb,
	"theme" text DEFAULT 'user' NOT NULL,
	"needs_run" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lessons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "progress" (
	"lesson_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "progress_lesson_id_user_id_pk" PRIMARY KEY("lesson_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "progress" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "definitions" ADD COLUMN "lesson_id" uuid;--> statement-breakpoint
ALTER TABLE "definitions" ADD COLUMN "learner_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "roles" text[] DEFAULT '{"student"}' NOT NULL;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_instructor_id_users_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_definition_id_definitions_id_fk" FOREIGN KEY ("definition_id") REFERENCES "public"."definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress" ADD CONSTRAINT "progress_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress" ADD CONSTRAINT "progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courses_instructor_id_index" ON "courses" USING btree ("instructor_id");--> statement-breakpoint
CREATE INDEX "enrolments_user_id_index" ON "enrolments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "lessons_course_id_position_index" ON "lessons" USING btree ("course_id","position");--> statement-breakpoint
ALTER TABLE "definitions" ADD CONSTRAINT "definitions_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "definitions" ADD CONSTRAINT "definitions_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "definitions" ADD CONSTRAINT "definitions_lessonId_learnerId_unique" UNIQUE("lesson_id","learner_id");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "courses", "lessons" TO "app_user";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "progress" TO "app_user";--> statement-breakpoint
GRANT SELECT, INSERT ON "enrolments" TO "app_user";--> statement-breakpoint
CREATE POLICY "learner reads" ON "definitions" AS PERMISSIVE FOR SELECT TO "app_user" USING ("definitions"."learner_id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "learner saves" ON "definitions" AS PERMISSIVE FOR UPDATE TO "app_user" USING ("definitions"."learner_id" = (select current_setting('app.user_id', true))) WITH CHECK ("definitions"."learner_id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "learner" ON "runs" AS PERMISSIVE FOR ALL TO "app_user" USING ("runs"."definition_id" in (select "id" from "definitions" where "learner_id" = (select current_setting('app.user_id', true)))) WITH CHECK (("runs"."definition_id", "runs"."workspace_id") in (select "id", "workspace_id" from "definitions" where "learner_id" = (select current_setting('app.user_id', true))));--> statement-breakpoint
CREATE POLICY "taught" ON "users" AS PERMISSIVE FOR SELECT TO "app_user" USING ((select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))) or "users"."id" in (select "user_id" from "enrolments" where "course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))))));--> statement-breakpoint
CREATE POLICY "own" ON "courses" AS PERMISSIVE FOR ALL TO "app_user" USING ((("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))))) WITH CHECK ((("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))));--> statement-breakpoint
CREATE POLICY "readable" ON "courses" AS PERMISSIVE FOR SELECT TO "app_user" USING ("courses"."is_published");--> statement-breakpoint
CREATE POLICY "own" ON "enrolments" AS PERMISSIVE FOR ALL TO "app_user" USING ("enrolments"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("enrolments"."user_id" = (select current_setting('app.user_id', true)) and (select 'student' = any(string_to_array(current_setting('app.roles', true), ','))) and "enrolments"."course_id" in (select "id" from "courses" where "is_published"));--> statement-breakpoint
CREATE POLICY "taught" ON "enrolments" AS PERMISSIVE FOR SELECT TO "app_user" USING ("enrolments"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))))));--> statement-breakpoint
CREATE POLICY "own" ON "lessons" AS PERMISSIVE FOR ALL TO "app_user" USING ("lessons"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))))) WITH CHECK ("lessons"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))))) and ("lessons"."definition_id" is null or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))) or "lessons"."definition_id" in (select "id" from "definitions" where "workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))))));--> statement-breakpoint
CREATE POLICY "readable" ON "lessons" AS PERMISSIVE FOR SELECT TO "app_user" USING ("lessons"."course_id" in (select "id" from "courses" where "is_published"));--> statement-breakpoint
CREATE POLICY "own" ON "progress" AS PERMISSIVE FOR ALL TO "app_user" USING ("progress"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("progress"."user_id" = (select current_setting('app.user_id', true)) and "progress"."lesson_id" in (select "id" from "lessons" where "course_id" in (select "course_id" from "enrolments" where "user_id" = (select current_setting('app.user_id', true)))));--> statement-breakpoint
CREATE POLICY "taught" ON "progress" AS PERMISSIVE FOR SELECT TO "app_user" USING ("progress"."lesson_id" in (select "id" from "lessons" where "course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))))));