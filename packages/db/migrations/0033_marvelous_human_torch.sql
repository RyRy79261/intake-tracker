CREATE TABLE "care_contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "share_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"contact_id" text NOT NULL,
	"link_hash" text NOT NULL,
	"link_enc" text NOT NULL,
	"code_hmac" text NOT NULL,
	"failed_tries" integer DEFAULT 0 NOT NULL,
	"locked_at" bigint,
	"scope" text[] NOT NULL,
	"data_from" bigint NOT NULL,
	"data_to" bigint,
	"expires_at" bigint,
	"revoked_at" bigint,
	"round" integer DEFAULT 1 NOT NULL,
	"last_email_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "share_grants_scope_check" CHECK (cardinality("share_grants"."scope") > 0),
	CONSTRAINT "share_grants_period_check" CHECK ("share_grants"."data_to" IS NULL OR "share_grants"."data_to" > "share_grants"."data_from")
);
--> statement-breakpoint
CREATE TABLE "share_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"grant_id" text NOT NULL,
	"round" integer NOT NULL,
	"expires_at" bigint NOT NULL,
	"used_at" bigint,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "share_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"grant_id" text NOT NULL,
	"at" bigint NOT NULL,
	"event" text NOT NULL,
	CONSTRAINT "share_log_event_check" CHECK ("share_log"."event" IN ('created','changed','new_code','wrong_code','locked','email_sent','signed_in','viewed','signed_out','revoked'))
);
--> statement-breakpoint
CREATE TABLE "share_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"grant_id" text NOT NULL,
	"round" integer NOT NULL,
	"expires_at" bigint NOT NULL,
	"ended_at" bigint,
	"last_seen_at" bigint,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "care_contacts" ADD CONSTRAINT "care_contacts_user_id_users_sync_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."users_sync"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_grants" ADD CONSTRAINT "share_grants_user_id_users_sync_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."users_sync"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_grants" ADD CONSTRAINT "share_grants_contact_id_care_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."care_contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_grant_id_share_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."share_grants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_log" ADD CONSTRAINT "share_log_grant_id_share_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."share_grants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_sessions" ADD CONSTRAINT "share_sessions_grant_id_share_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."share_grants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_care_contacts_user" ON "care_contacts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_share_grants_link" ON "share_grants" USING btree ("link_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_share_grants_contact" ON "share_grants" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "idx_share_grants_user" ON "share_grants" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_share_links_grant" ON "share_links" USING btree ("grant_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_share_log_grant_at" ON "share_log" USING btree ("grant_id","at");--> statement-breakpoint
CREATE INDEX "idx_share_sessions_grant" ON "share_sessions" USING btree ("grant_id");--> statement-breakpoint
CREATE INDEX "idx_share_sessions_expires" ON "share_sessions" USING btree ("expires_at");