ALTER TABLE "runs" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "sandboxes" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sandboxes_user_id_index" ON "sandboxes" USING btree ("user_id");--> statement-breakpoint
CREATE POLICY "starter" ON "runs" AS RESTRICTIVE FOR INSERT TO "app_user" WITH CHECK ("runs"."user_id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
ALTER POLICY "readable" ON "sandboxes" TO app_user USING ("sandboxes"."user_id" = (select current_setting('app.user_id', true)) or ("sandboxes"."user_id" is null and ("sandboxes"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))) or "sandboxes"."workspace_id" in (select "id" from "former_workspaces" where "owner_id" = (select current_setting('app.user_id', true))) or "sandboxes"."workspace_id" = '_shared')));--> statement-breakpoint
ALTER POLICY "readable" ON "snapshots" TO app_user USING (("snapshots"."workspace_id" in (select "id" from "workspaces" where "owner_id" = (select current_setting('app.user_id', true))) or "snapshots"."workspace_id" in (select "id" from "former_workspaces" where "owner_id" = (select current_setting('app.user_id', true))) or "snapshots"."workspace_id" = '_shared'));--> statement-breakpoint
-- Who pays for a run is fixed when it starts, so users may only change how it went.
REVOKE UPDATE ON "runs" FROM "app_user";--> statement-breakpoint
GRANT UPDATE ("workflow_run_id", "status", "error", "finished_at") ON "runs" TO "app_user";
