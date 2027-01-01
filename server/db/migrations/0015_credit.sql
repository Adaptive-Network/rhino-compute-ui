CREATE TABLE "credit_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"micros" bigint NOT NULL,
	"is_live" boolean NOT NULL,
	"run_id" uuid,
	"margin_percent" double precision DEFAULT 0 NOT NULL,
	"is_settled" boolean DEFAULT true NOT NULL,
	"payment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_entries_runId_kind_unique" UNIQUE("run_id","kind"),
	CONSTRAINT "credit_entries_paymentId_kind_unique" UNIQUE("payment_id","kind")
);
--> statement-breakpoint
ALTER TABLE "credit_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"cents" integer NOT NULL,
	"is_live" boolean NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"session_id" text,
	"payment_intent_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	CONSTRAINT "payments_sessionId_unique" UNIQUE("session_id"),
	CONSTRAINT "payments_paymentIntentId_unique" UNIQUE("payment_intent_id")
);
--> statement-breakpoint
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credit_entries_user_id_created_at_index" ON "credit_entries" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "payments_user_id_index" ON "payments" USING btree ("user_id");--> statement-breakpoint
CREATE POLICY "readable" ON "credit_entries" AS PERMISSIVE FOR SELECT TO "app_user" USING ("credit_entries"."user_id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
CREATE POLICY "readable" ON "payments" AS PERMISSIVE FOR SELECT TO "app_user" USING ("payments"."user_id" = (select current_setting('app.user_id', true)));--> statement-breakpoint
-- Only to read: nobody gives themselves credit.
GRANT SELECT ON "payments", "credit_entries" TO "app_user";
