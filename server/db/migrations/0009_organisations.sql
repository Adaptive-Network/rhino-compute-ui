-- For the policies of definitions. It tells nothing but the id.
CREATE FUNCTION "course_of_step"("step" uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select lessons.course_id from steps join lessons on lessons.id = steps.lesson_id where steps.id = step
$$;--> statement-breakpoint
CREATE TABLE "fga_changes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"is_delete" boolean NOT NULL,
	"user" text NOT NULL,
	"relation" text NOT NULL,
	"object" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fga_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fga_models" (
	"hash" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"model_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fga_models" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"email" text NOT NULL,
	"roles" text[] NOT NULL,
	"invited_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_organisationId_email_unique" UNIQUE("organisation_id","email")
);
--> statement-breakpoint
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "members" (
	"organisation_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"roles" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_organisation_id_user_id_pk" PRIMARY KEY("organisation_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "organisations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organisations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "organisation_id" uuid;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "organisation_id" uuid;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "members_user_id_index" ON "members" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courses_organisation_id_index" ON "courses" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "workspaces_organisation_id_index" ON "workspaces" USING btree ("organisation_id");--> statement-breakpoint
CREATE POLICY "maker" ON "courses" AS RESTRICTIVE FOR INSERT TO "app_user" WITH CHECK ("courses"."instructor_id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "readable" ON "plugins" AS PERMISSIVE FOR SELECT TO "app_user" USING ("plugins"."workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))));--> statement-breakpoint
CREATE POLICY "readable" ON "workspaces" AS PERMISSIVE FOR SELECT TO "app_user" USING ("workspaces"."id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))));--> statement-breakpoint
CREATE POLICY "maker" ON "workspaces" AS RESTRICTIVE FOR INSERT TO "app_user" WITH CHECK ("workspaces"."owner_id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "readable" ON "invitations" AS PERMISSIVE FOR SELECT TO "app_user" USING ("invitations"."organisation_id" in (select unnest(string_to_array(current_setting('app.organisations_manage', true), ',')::uuid[])) or "invitations"."email" = (select lower("email") from "users" where "id" = (select current_setting('app.user_id', true))));--> statement-breakpoint
CREATE POLICY "readable" ON "members" AS PERMISSIVE FOR SELECT TO "app_user" USING ("members"."user_id" = (select current_setting('app.user_id', true)) or "members"."organisation_id" in (select unnest(string_to_array(current_setting('app.organisations_manage', true), ',')::uuid[])));--> statement-breakpoint
CREATE POLICY "readable" ON "organisations" AS PERMISSIVE FOR SELECT TO "app_user" USING ("organisations"."id" in (select unnest(string_to_array(current_setting('app.organisations_view', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "own" ON "chapters" TO app_user USING ("chapters"."course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[]))) WITH CHECK ("chapters"."course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "readable" ON "chapters" TO app_user USING ("chapters"."course_id" in (select unnest(string_to_array(current_setting('app.courses_view', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "own" ON "courses" TO app_user USING ("courses"."id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[]))) WITH CHECK ("courses"."id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "readable" ON "courses" TO app_user USING ("courses"."id" in (select unnest(string_to_array(current_setting('app.courses_view', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "own" ON "definitions" TO app_user USING ("definitions"."workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))) and ("definitions"."learner_id" is null or "course_of_step"("definitions"."step_id") in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])))) WITH CHECK ("definitions"."workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))) and ("definitions"."learner_id" is null or "course_of_step"("definitions"."step_id") in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[]))));--> statement-breakpoint
ALTER POLICY "own" ON "enrolments" TO app_user USING ("enrolments"."user_id" = (select current_setting('app.user_id', true))) WITH CHECK ("enrolments"."user_id" = (select current_setting('app.user_id', true)) and "enrolments"."course_id" in (select unnest(string_to_array(current_setting('app.courses_join', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "taught" ON "enrolments" TO app_user USING ("enrolments"."course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "addable" ON "former_workspaces" TO app_user WITH CHECK (("former_workspaces"."id", "former_workspaces"."owner_id") in (select "id", "owner_id" from "workspaces" where "id" in (select unnest(string_to_array(current_setting('app.workspaces_manage', true), ',')))));--> statement-breakpoint
ALTER POLICY "readable" ON "images" TO app_user USING ("images"."workspace_id" is null or "images"."workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))));--> statement-breakpoint
ALTER POLICY "own" ON "lessons" TO app_user USING ("lessons"."course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[]))) WITH CHECK ("lessons"."course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])) and ("lessons"."chapter_id" is null or ("lessons"."chapter_id", "lessons"."course_id") in (select "id", "course_id" from "chapters")));--> statement-breakpoint
ALTER POLICY "readable" ON "lessons" TO app_user USING ("lessons"."course_id" in (select unnest(string_to_array(current_setting('app.courses_view', true), ',')::uuid[])));--> statement-breakpoint
ALTER POLICY "own" ON "plugin_parts" TO app_user USING ("plugin_parts"."plugin_id" in (select "id" from "plugins" where "workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_manage', true), ','))))) WITH CHECK ("plugin_parts"."plugin_id" in (select "id" from "plugins" where "workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_manage', true), ',')))));--> statement-breakpoint
ALTER POLICY "own" ON "plugins" TO app_user USING ("plugins"."workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_manage', true), ',')))) WITH CHECK ("plugins"."workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_manage', true), ','))));--> statement-breakpoint
ALTER POLICY "taught" ON "progress" TO app_user USING ("progress"."step_id" in (select "id" from "steps" where "lesson_id" in (select "id" from "lessons" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])))));--> statement-breakpoint
ALTER POLICY "own" ON "runs" TO app_user USING ("runs"."workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))) and ("runs"."definition_id" is null or "runs"."definition_id" in (select "id" from "definitions"))) WITH CHECK ("runs"."workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))) and ("runs"."definition_id" is null or "runs"."definition_id" in (select "id" from "definitions")));--> statement-breakpoint
ALTER POLICY "own" ON "steps" TO app_user USING ("steps"."lesson_id" in (select "id" from "lessons" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[])))) WITH CHECK ("steps"."lesson_id" in (select "id" from "lessons" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[]))) and ((select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))) or (("steps"."definition_id" is null or "steps"."definition_id" in (select "id" from "definitions" where "workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))))) and ("steps"."solution_id" is null or "steps"."solution_id" in (select "id" from "definitions" where "workspace_id" in (select unnest(string_to_array(current_setting('app.workspaces_use', true), ','))))))));--> statement-breakpoint
ALTER POLICY "readable" ON "steps" TO app_user USING ("steps"."lesson_id" in (select "id" from "lessons" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_view', true), ',')::uuid[]))));--> statement-breakpoint
ALTER POLICY "taught" ON "users" TO app_user USING ((select 'admin' = any(string_to_array(current_setting('app.roles', true), ','))) or "users"."id" in (select "user_id" from "enrolments" where "course_id" in (select unnest(string_to_array(current_setting('app.courses_edit', true), ',')::uuid[]))) or "users"."id" in (select "user_id" from "members" where "organisation_id" in (select unnest(string_to_array(current_setting('app.organisations_manage', true), ',')::uuid[]))));--> statement-breakpoint
ALTER POLICY "own" ON "workspaces" TO app_user USING ("workspaces"."id" in (select unnest(string_to_array(current_setting('app.workspaces_manage', true), ',')))) WITH CHECK ("workspaces"."id" in (select unnest(string_to_array(current_setting('app.workspaces_manage', true), ','))));--> statement-breakpoint
GRANT SELECT ON "organisations", "members", "invitations" TO "app_user";--> statement-breakpoint
-- Who owns something, and which organisation it is in, can't be changed by a query of a user.
REVOKE UPDATE ON "workspaces", "courses" FROM "app_user";--> statement-breakpoint
GRANT UPDATE ("name", "description", "packages", "component_filter", "own_templates", "updated_at") ON "workspaces" TO "app_user";--> statement-breakpoint
GRANT UPDATE ("title", "description", "is_published", "daily_runs", "updated_at") ON "courses" TO "app_user";--> statement-breakpoint
-- What a row means to OpenFGA. The names are those in openfga/model.fga.
CREATE FUNCTION "fga_tuples"("kind" text, "item" jsonb) RETURNS TABLE ("user" text, "relation" text, "object" text) LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  select 'user:' || (item->>'id'), role, 'app:main' from jsonb_array_elements_text(item->'roles') role where kind = 'users'
  union all select 'app:main', 'app', 'organisation:' || (item->>'id') where kind = 'organisations' and item ? 'id'
  union all select 'user:' || (item->>'user_id'), role, 'organisation:' || (item->>'organisation_id') from jsonb_array_elements_text(item->'roles') role where kind = 'members'
  union all select 'organisation:' || (item->>'organisation_id'), 'organisation', 'workspace:' || (item->>'id') where kind = 'workspaces' and item->>'organisation_id' is not null
  union all select 'user:' || (item->>'owner_id'), 'owner', 'workspace:' || (item->>'id') where kind = 'workspaces' and item->>'organisation_id' is null and item->>'owner_id' is not null
  union all select coalesce('organisation:' || (item->>'organisation_id'), 'app:main'), case when item->>'organisation_id' is null then 'app' else 'organisation' end, 'course:' || (item->>'id') where kind = 'courses' and item ? 'id'
  union all select 'user:' || (item->>'instructor_id'), 'teacher', 'course:' || (item->>'id') where kind = 'courses' and item ? 'id'
  union all select coalesce('organisation:' || (item->>'organisation_id') || '#member', 'user:*'), 'audience', 'course:' || (item->>'id') where kind = 'courses' and (item->>'is_published')::boolean
$$;--> statement-breakpoint
-- Runs as the owner of the tables, because a user's own changes end up here too.
CREATE FUNCTION "fga_note"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare
  was jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}' end;
  now jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}' end;
begin
  insert into fga_changes (is_delete, "user", relation, object)
    select true, gone.* from (select * from fga_tuples(tg_table_name, was) except select * from fga_tuples(tg_table_name, now)) gone
    union all
    select false, added.* from (select * from fga_tuples(tg_table_name, now) except select * from fga_tuples(tg_table_name, was)) added;
  return null;
end $$;--> statement-breakpoint
-- Everything there is, for a new OpenFGA or a new version of the model.
CREATE FUNCTION "fga_resend"() RETURNS void LANGUAGE sql SET search_path = public AS $$
  insert into fga_changes (is_delete, "user", relation, object)
    select false, tuples.* from (
      select 'users' as kind, jsonb_build_object('id', id, 'roles', roles) as item from users
      union all select 'organisations', jsonb_build_object('id', id) from organisations
      union all select 'members', to_jsonb(members) from members
      union all select 'workspaces', jsonb_build_object('id', id, 'owner_id', owner_id, 'organisation_id', organisation_id) from workspaces
      union all select 'courses', jsonb_build_object('id', id, 'instructor_id', instructor_id, 'organisation_id', organisation_id, 'is_published', is_published) from courses
    ) items, lateral fga_tuples(kind, item) tuples
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "fga_note"(), "fga_resend"() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE OR UPDATE OF "roles" ON "users" FOR EACH ROW EXECUTE FUNCTION "fga_note"();--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE ON "organisations" FOR EACH ROW EXECUTE FUNCTION "fga_note"();--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE OR UPDATE ON "members" FOR EACH ROW EXECUTE FUNCTION "fga_note"();--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE OR UPDATE OF "owner_id", "organisation_id" ON "workspaces" FOR EACH ROW EXECUTE FUNCTION "fga_note"();--> statement-breakpoint
CREATE TRIGGER "fga" AFTER INSERT OR DELETE OR UPDATE OF "instructor_id", "organisation_id", "is_published" ON "courses" FOR EACH ROW EXECUTE FUNCTION "fga_note"();
