ALTER TABLE "organisations" ALTER COLUMN "type" SET DEFAULT 'business';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "roles" SET DEFAULT '{"student","instructor"}';--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "included_runs" integer;--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "included_runs" integer;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "payer_id" text;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_payer_id_users_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER POLICY "own" ON "enrolments" TO app_user USING ("enrolments"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("enrolments"."user_id" = (select current_setting('app.user_id', true)) and "enrolments"."course_id" in (select unnest(string_to_array(current_setting('app.courses_join', true), ',')::uuid[])) and "enrolments"."cohort_id" is null and "enrolments"."stream_id" is null and ("enrolments"."included_runs" is null or ("enrolments"."course_id", "enrolments"."included_runs") in (select "id", "included_runs" from "courses")));--> statement-breakpoint
ALTER POLICY "starter" ON "runs" TO app_user WITH CHECK ("runs"."user_id" = (select current_setting('app.user_id', true)) and ("runs"."payer_id" is null or ("runs"."payer_id", (select "course_of_step"("step_id") from "definitions" where "id" = "runs"."definition_id" and "learner_id" = (select current_setting('app.user_id', true)))) in (select "instructor_id", "id" from "courses" where "id" in (select "course_id" from "enrolments" where "user_id" = (select current_setting('app.user_id', true)) and "included_runs" is not null))));--> statement-breakpoint
-- What was general is a business now. A school that an admin hasn't marked yet can be changed on its page.
UPDATE "organisations" SET "type" = 'business' WHERE "type" = 'general';--> statement-breakpoint
-- Anyone can teach in the global organisation, also who is there already.
UPDATE "users" SET "roles" = '{"student","instructor"}' WHERE "roles" = '{"student"}';--> statement-breakpoint
GRANT UPDATE ("included_runs") ON "courses" TO "app_user";
