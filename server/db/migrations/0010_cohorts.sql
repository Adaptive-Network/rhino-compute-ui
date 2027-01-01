CREATE TABLE "class_list" (
	"cohort_id" uuid NOT NULL,
	"email" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "class_list_cohort_id_email_pk" PRIMARY KEY("cohort_id","email")
);
--> statement-breakpoint
ALTER TABLE "class_list" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cohort_instructors" (
	"cohort_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cohort_instructors_cohort_id_user_id_pk" PRIMARY KEY("cohort_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "cohort_instructors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cohorts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"name" text NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"join_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cohorts_joinCode_unique" UNIQUE("join_code")
);
--> statement-breakpoint
ALTER TABLE "cohorts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "is_open" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "cohort_id" uuid;--> statement-breakpoint
ALTER TABLE "class_list" ADD CONSTRAINT "class_list_cohort_id_cohorts_id_fk" FOREIGN KEY ("cohort_id") REFERENCES "public"."cohorts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_instructors" ADD CONSTRAINT "cohort_instructors_cohort_id_cohorts_id_fk" FOREIGN KEY ("cohort_id") REFERENCES "public"."cohorts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_instructors" ADD CONSTRAINT "cohort_instructors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohorts" ADD CONSTRAINT "cohorts_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "class_list_email_index" ON "class_list" USING btree ("email");--> statement-breakpoint
CREATE INDEX "cohort_instructors_user_id_index" ON "cohort_instructors" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "cohorts_course_id_index" ON "cohorts" USING btree ("course_id");--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_cohort_id_cohorts_id_fk" FOREIGN KEY ("cohort_id") REFERENCES "public"."cohorts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrolments_cohort_id_index" ON "enrolments" USING btree ("cohort_id");--> statement-breakpoint
CREATE POLICY "cohort reads" ON "definitions" AS PERMISSIVE FOR SELECT TO "app_user" USING (("definitions"."learner_id", "course_of_step"("definitions"."step_id")) in (select "user_id", "course_id" from "enrolments" where "cohort_id" in (select unnest(string_to_array(current_setting('app.cohorts_teach', true), ',')::uuid[]))));--> statement-breakpoint
CREATE POLICY "cohort reads" ON "runs" AS PERMISSIVE FOR SELECT TO "app_user" USING ("runs"."definition_id" in (select "id" from "definitions" where ("learner_id", "course_of_step"("step_id")) in (select "user_id", "course_id" from "enrolments" where "cohort_id" in (select unnest(string_to_array(current_setting('app.cohorts_teach', true), ',')::uuid[])))));--> statement-breakpoint
CREATE POLICY "readable" ON "class_list" AS PERMISSIVE FOR SELECT TO "app_user" USING ("class_list"."cohort_id" in (select unnest(string_to_array(current_setting('app.cohorts_teach', true), ',')::uuid[])) or "class_list"."cohort_id" in (select "id" from "cohorts" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[]))));--> statement-breakpoint
CREATE POLICY "readable" ON "cohort_instructors" AS PERMISSIVE FOR SELECT TO "app_user" USING ("cohort_instructors"."cohort_id" in (select unnest(string_to_array(current_setting('app.cohorts_teach', true), ',')::uuid[])) or "cohort_instructors"."cohort_id" in (select "id" from "cohorts" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[]))));--> statement-breakpoint
CREATE POLICY "readable" ON "cohorts" AS PERMISSIVE FOR SELECT TO "app_user" USING ("cohorts"."course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])) or "cohorts"."id" in (select unnest(string_to_array(current_setting('app.cohorts_teach', true), ',')::uuid[])) or "cohorts"."id" in (select "cohort_id" from "enrolments" where "user_id" = (select current_setting('app.user_id', true))));--> statement-breakpoint
ALTER POLICY "own" ON "enrolments" TO app_user USING ("enrolments"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("enrolments"."user_id" = (select current_setting('app.user_id', true)) and "enrolments"."course_id" in (select unnest(string_to_array(current_setting('app.courses_join', true), ',')::uuid[])) and "enrolments"."cohort_id" is null);--> statement-breakpoint
ALTER POLICY "taught" ON "enrolments" TO app_user USING ("enrolments"."course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])) or "enrolments"."cohort_id" in (select unnest(string_to_array(current_setting('app.cohorts_teach', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "taught" ON "progress" TO app_user USING ("progress"."step_id" in (select "id" from "steps" where "lesson_id" in (select "id" from "lessons" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])))) or ("progress"."user_id", "course_of_step"("progress"."step_id")) in (select "user_id", "course_id" from "enrolments" where "cohort_id" in (select unnest(string_to_array(current_setting('app.cohorts_teach', true), ',')::uuid[]))));--> statement-breakpoint
ALTER POLICY "taught" ON "users" TO app_user USING ((select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))) or "users"."id" in (select "user_id" from "enrolments" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])) or "cohort_id" in (select unnest(string_to_array(current_setting('app.cohorts_teach', true), ',')::uuid[]))) or "users"."id" in (select "user_id" from "members" where "organisation_id" in (select unnest(string_to_array(current_setting('app.organisations_manage', true), ',')::uuid[]))) or "users"."id" in (select "user_id" from "cohort_instructors"));--> statement-breakpoint
GRANT SELECT ON "cohorts", "cohort_instructors", "class_list" TO "app_user";--> statement-breakpoint
GRANT UPDATE ("is_open") ON "courses" TO "app_user";--> statement-breakpoint
-- The same two functions as before, with cohorts.
CREATE OR REPLACE FUNCTION "fga_tuples"("kind" text, "item" jsonb) RETURNS TABLE ("user" text, "relation" text, "object" text) LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  select 'user:' || (item->>'id'), role, 'app:main' from jsonb_array_elements_text(item->'roles') role where kind = 'users'
  union all select 'app:main', 'app', 'organisation:' || (item->>'id') where kind = 'organisations' and item ? 'id'
  union all select 'user:' || (item->>'user_id'), role, 'organisation:' || (item->>'organisation_id') from jsonb_array_elements_text(item->'roles') role where kind = 'members'
  union all select 'organisation:' || (item->>'organisation_id'), 'organisation', 'workspace:' || (item->>'id') where kind = 'workspaces' and item->>'organisation_id' is not null
  union all select 'user:' || (item->>'owner_id'), 'owner', 'workspace:' || (item->>'id') where kind = 'workspaces' and item->>'organisation_id' is null and item->>'owner_id' is not null
  union all select coalesce('organisation:' || (item->>'organisation_id'), 'app:main'), case when item->>'organisation_id' is null then 'app' else 'organisation' end, 'course:' || (item->>'id') where kind = 'courses' and item ? 'id'
  union all select 'user:' || (item->>'instructor_id'), 'teacher', 'course:' || (item->>'id') where kind = 'courses' and item ? 'id'
  union all select coalesce('organisation:' || (item->>'organisation_id') || '#member', 'user:*'), 'audience', 'course:' || (item->>'id') where kind = 'courses' and (item->>'is_published')::boolean and (item->>'is_open')::boolean
  union all select 'user:*', 'published', 'course:' || (item->>'id') where kind = 'courses' and (item->>'is_published')::boolean
  union all select 'cohort:' || (item->>'id'), 'cohort', 'course:' || (item->>'course_id') where kind = 'cohorts' and item ? 'id'
  union all select 'course:' || (item->>'course_id'), 'course', 'cohort:' || (item->>'id') where kind = 'cohorts' and item ? 'id'
  union all select 'user:' || (item->>'user_id'), 'instructor', 'cohort:' || (item->>'cohort_id') where kind = 'cohort_instructors' and item ? 'cohort_id'
  union all select 'user:' || (item->>'user_id'), 'student', 'cohort:' || (item->>'cohort_id') where kind = 'enrolments' and item->>'cohort_id' is not null
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "fga_resend"() RETURNS void LANGUAGE sql SET search_path = public AS $$
  insert into fga_changes (is_delete, "user", relation, object)
    select false, tuples.* from (
      select 'users' as kind, jsonb_build_object('id', id, 'roles', roles) as item from users
      union all select 'organisations', jsonb_build_object('id', id) from organisations
      union all select 'members', to_jsonb(members) from members
      union all select 'workspaces', jsonb_build_object('id', id, 'owner_id', owner_id, 'organisation_id', organisation_id) from workspaces
      union all select 'courses', jsonb_build_object('id', id, 'instructor_id', instructor_id, 'organisation_id', organisation_id, 'is_published', is_published, 'is_open', is_open) from courses
      union all select 'cohorts', jsonb_build_object('id', id, 'course_id', course_id) from cohorts
      union all select 'cohort_instructors', to_jsonb(cohort_instructors) from cohort_instructors
      union all select 'enrolments', to_jsonb(enrolments) from enrolments where cohort_id is not null
    ) items, lateral fga_tuples(kind, item) tuples
$$;--> statement-breakpoint
DROP TRIGGER "fga" ON "courses";--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE OR UPDATE OF "instructor_id", "organisation_id", "is_published", "is_open" ON "courses" FOR EACH ROW EXECUTE FUNCTION "fga_note"();--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE ON "cohorts" FOR EACH ROW EXECUTE FUNCTION "fga_note"();--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE ON "cohort_instructors" FOR EACH ROW EXECUTE FUNCTION "fga_note"();--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE OR UPDATE OF "cohort_id" ON "enrolments" FOR EACH ROW EXECUTE FUNCTION "fga_note"();
