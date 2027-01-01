ALTER TABLE "lessons" RENAME TO "steps";--> statement-breakpoint
ALTER TABLE "definitions" RENAME COLUMN "lesson_id" TO "step_id";--> statement-breakpoint
ALTER TABLE "progress" RENAME COLUMN "lesson_id" TO "step_id";--> statement-breakpoint
ALTER TABLE "definitions" DROP CONSTRAINT "definitions_lessonId_learnerId_unique";--> statement-breakpoint
ALTER TABLE "definitions" DROP CONSTRAINT "definitions_lesson_id_lessons_id_fk";
--> statement-breakpoint
ALTER TABLE "steps" DROP CONSTRAINT "lessons_course_id_courses_id_fk";
--> statement-breakpoint
ALTER TABLE "steps" DROP CONSTRAINT "lessons_definition_id_definitions_id_fk";
--> statement-breakpoint
ALTER TABLE "steps" DROP CONSTRAINT "lessons_solution_id_definitions_id_fk";
--> statement-breakpoint
ALTER TABLE "progress" DROP CONSTRAINT "progress_lesson_id_lessons_id_fk";
--> statement-breakpoint
DROP INDEX "lessons_course_id_position_index";--> statement-breakpoint
ALTER TABLE "progress" DROP CONSTRAINT "progress_lesson_id_user_id_pk";--> statement-breakpoint
ALTER TABLE "progress" ADD CONSTRAINT "progress_step_id_user_id_pk" PRIMARY KEY("step_id","user_id");--> statement-breakpoint
ALTER TABLE "definitions" ADD CONSTRAINT "definitions_step_id_steps_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."steps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steps" ADD CONSTRAINT "steps_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steps" ADD CONSTRAINT "steps_definition_id_definitions_id_fk" FOREIGN KEY ("definition_id") REFERENCES "public"."definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steps" ADD CONSTRAINT "steps_solution_id_definitions_id_fk" FOREIGN KEY ("solution_id") REFERENCES "public"."definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress" ADD CONSTRAINT "progress_step_id_steps_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."steps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "steps_course_id_position_index" ON "steps" USING btree ("course_id","position");--> statement-breakpoint
ALTER TABLE "definitions" ADD CONSTRAINT "definitions_stepId_learnerId_unique" UNIQUE("step_id","learner_id");--> statement-breakpoint
ALTER POLICY "own" ON "steps" TO app_user USING ("steps"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))))) WITH CHECK ("steps"."course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))))) and ((select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))) or (("steps"."definition_id" is null or "steps"."definition_id" in (select "id" from "definitions" where "workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))))) and ("steps"."solution_id" is null or "steps"."solution_id" in (select "id" from "definitions" where "workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))))))));--> statement-breakpoint
ALTER POLICY "readable" ON "steps" TO app_user USING ("steps"."course_id" in (select "id" from "courses" where "is_published"));--> statement-breakpoint
ALTER POLICY "own" ON "progress" TO app_user USING ("progress"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("progress"."user_id" = (select current_setting('app.user_id', true)) and "progress"."step_id" in (select "id" from "steps" where "course_id" in (select "course_id" from "enrolments" where "user_id" = (select current_setting('app.user_id', true)))));--> statement-breakpoint
ALTER POLICY "taught" ON "progress" TO app_user USING ("progress"."step_id" in (select "id" from "steps" where "course_id" in (select "id" from "courses" where (("instructor_id" = (select current_setting('app.user_id', true)) and (select 'instructor' = any(string_to_array(current_setting('app.roles', true), ',')))) or (select 'admin' = any(string_to_array(current_setting('app.roles', true), ',')))))));