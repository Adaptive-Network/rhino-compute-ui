CREATE TABLE "cleanups" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"target" text NOT NULL,
	"due_at" timestamp with time zone DEFAULT now() NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cleanups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "cleanups_due_at_index" ON "cleanups" USING btree ("due_at");--> statement-breakpoint
-- Notes what a deleted row leaves in other services, in the same transaction, also when it goes with something else. Runs
-- as the owner of the tables, because users' deletes end up here too and `app_user` can't write to this table.
CREATE FUNCTION "cleanup_note"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  if tg_table_name = 'workspaces' then
    insert into cleanups (kind, target) values ('workspace', old.id);
  elsif tg_table_name = 'plugins' then
    insert into cleanups (kind, target) values ('file', 'workspaces/' || old.workspace_id || '/plugins/' || old.id);
  elsif old.kind = 'solve' then
    -- A run that is still going may write its files after this. No run takes longer than that.
    insert into cleanups (kind, target, due_at)
      select 'file', 'workspaces/' || old.workspace_id || '/runs/' || old.id || '/' || file, case when old.status = 'running' then now() + interval '6 hours' else now() end
      from unnest(array['output.json', 'definition.ghx']) file;
  end if;
  return null;
end
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "cleanup_note"() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER "cleanup" AFTER DELETE ON "workspaces" FOR EACH ROW EXECUTE FUNCTION "cleanup_note"();--> statement-breakpoint
CREATE TRIGGER "cleanup" AFTER DELETE ON "plugins" FOR EACH ROW EXECUTE FUNCTION "cleanup_note"();--> statement-breakpoint
CREATE TRIGGER "cleanup" AFTER DELETE ON "runs" FOR EACH ROW EXECUTE FUNCTION "cleanup_note"();
