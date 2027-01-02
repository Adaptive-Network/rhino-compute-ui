CREATE TABLE "beta" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"places" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "one_row" CHECK ("beta"."id" = 1),
	CONSTRAINT "places_positive" CHECK ("beta"."places" >= 0)
);
--> statement-breakpoint
ALTER TABLE "beta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "beta_people" (
	"email" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_blocked" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "beta_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "join_code" text;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "has_cohorts" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "is_invited" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_joinCode_unique" UNIQUE("join_code");--> statement-breakpoint
ALTER POLICY "own" ON "enrolments" TO app_user USING ("enrolments"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("enrolments"."user_id" = (select current_setting('app.user_id', true)) and "enrolments"."course_id" in (select unnest(string_to_array(current_setting('app.courses_join', true), ',')::uuid[])) and "enrolments"."cohort_id" is null and not "enrolments"."is_invited" and "enrolments"."stream_id" is null and ("enrolments"."included_runs" is null or ("enrolments"."course_id", "enrolments"."included_runs") in (select "id", "included_runs" from "courses")));--> statement-breakpoint
-- Courses that are taught in cohorts already go on with them.
UPDATE "courses" SET "has_cohorts" = true WHERE "id" IN (SELECT "course_id" FROM "cohorts");--> statement-breakpoint
INSERT INTO "beta" ("id") VALUES (1);--> statement-breakpoint
GRANT UPDATE ("has_cohorts") ON "courses" TO "app_user";--> statement-breakpoint
-- Who keeps a course by invitation has a relation with the course itself in OpenFGA. The rest is as before.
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
  union all select 'user:' || (item->>'user_id'), 'student', 'course:' || (item->>'course_id') where kind = 'enrolments' and (item->>'is_invited')::boolean
  union all select 'stream:' || (item->>'id'), 'stream', 'cohort:' || (item->>'cohort_id') where kind = 'streams' and item ? 'id'
  union all select 'cohort:' || (item->>'cohort_id'), 'cohort', 'stream:' || (item->>'id') where kind = 'streams' and item ? 'id'
  union all select 'user:' || (item->>'tutor_id'), 'tutor', 'stream:' || (item->>'id') where kind = 'streams' and item ? 'id'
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
      union all select 'streams', to_jsonb(streams) from streams
      union all select 'enrolments', to_jsonb(enrolments) from enrolments where cohort_id is not null or is_invited
    ) items, lateral fga_tuples(kind, item) tuples
$$;--> statement-breakpoint
DROP TRIGGER "fga" ON "enrolments";--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE OR UPDATE OF "cohort_id", "is_invited" ON "enrolments" FOR EACH ROW EXECUTE FUNCTION "fga_note"();
