-- All of this happens in one transaction. Nobody can add an address between the clean-up and the index.
LOCK TABLE "users" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint
-- Where accounts share an address, the newest keeps it. The others keep everything else, and get their address back when
-- that person signs in. Without this, the index below would fail on them, and the deployment with it.
UPDATE "users" SET "email" = NULL WHERE "id" IN (
  SELECT "id" FROM (SELECT "id", row_number() OVER (PARTITION BY lower("email") ORDER BY "created_at" DESC, "id") AS "place" FROM "users" WHERE "email" IS NOT NULL) "ranked"
  WHERE "place" > 1
);--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree (lower("email"));
