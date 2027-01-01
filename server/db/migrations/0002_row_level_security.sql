-- Roles belong to the whole server and not to one database, so this one may be there already. It can't sign in:
-- the server connects as the owner of the tables, and becomes app_user for the length of a transaction.
DO $$ BEGIN
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN CREATE ROLE "app_user" NOLOGIN; END IF;
END $$;--> statement-breakpoint
GRANT "app_user" TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA "public" TO "app_user";--> statement-breakpoint
GRANT SELECT, UPDATE ("theme") ON "users" TO "app_user";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "workspaces", "plugins", "plugin_parts", "definitions" TO "app_user";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "runs" TO "app_user";--> statement-breakpoint
GRANT SELECT, INSERT ON "former_workspaces" TO "app_user";--> statement-breakpoint
GRANT SELECT ON "images", "sandboxes", "snapshots" TO "app_user";--> statement-breakpoint
ALTER TABLE "definitions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "former_workspaces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plugin_parts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plugins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rhino_starts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sandboxes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workspaces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "own" ON "definitions" AS PERMISSIVE FOR ALL TO "app_user" USING ("definitions"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true)))) WITH CHECK ("definitions"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))));--> statement-breakpoint
CREATE POLICY "readable" ON "former_workspaces" AS PERMISSIVE FOR SELECT TO "app_user" USING ("former_workspaces"."owner_id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "addable" ON "former_workspaces" AS PERMISSIVE FOR INSERT TO "app_user" WITH CHECK ("former_workspaces"."owner_id" = (select current_setting('app.user_id', true)) and "former_workspaces"."id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))));--> statement-breakpoint
CREATE POLICY "readable" ON "images" AS PERMISSIVE FOR SELECT TO "app_user" USING ("images"."workspace_id" is null or "images"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))));--> statement-breakpoint
CREATE POLICY "own" ON "plugin_parts" AS PERMISSIVE FOR ALL TO "app_user" USING ("plugin_parts"."plugin_id" in (select "id" from "plugins")) WITH CHECK ("plugin_parts"."plugin_id" in (select "id" from "plugins"));--> statement-breakpoint
CREATE POLICY "own" ON "plugins" AS PERMISSIVE FOR ALL TO "app_user" USING ("plugins"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true)))) WITH CHECK ("plugins"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))));--> statement-breakpoint
CREATE POLICY "own" ON "runs" AS PERMISSIVE FOR ALL TO "app_user" USING ("runs"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true)))) WITH CHECK ("runs"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))));--> statement-breakpoint
CREATE POLICY "readable" ON "sandboxes" AS PERMISSIVE FOR SELECT TO "app_user" USING ("sandboxes"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))) or "sandboxes"."workspace_id" in (select "id" from "former_workspaces" where "owner_id" = (select current_setting('app.user_id', true))) or "sandboxes"."workspace_id" = '_shared');--> statement-breakpoint
CREATE POLICY "readable" ON "snapshots" AS PERMISSIVE FOR SELECT TO "app_user" USING ("snapshots"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))) or "snapshots"."workspace_id" in (select "id" from "former_workspaces" where "owner_id" = (select current_setting('app.user_id', true))) or "snapshots"."workspace_id" = '_shared');--> statement-breakpoint
CREATE POLICY "own" ON "users" AS PERMISSIVE FOR ALL TO "app_user" USING ("users"."id" = (select current_setting('app.user_id', true))) WITH CHECK ("users"."id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "own" ON "workspaces" AS PERMISSIVE FOR ALL TO "app_user" USING ("workspaces"."owner_id" = (select current_setting('app.user_id', true))) WITH CHECK ("workspaces"."owner_id" = (select current_setting('app.user_id', true)));