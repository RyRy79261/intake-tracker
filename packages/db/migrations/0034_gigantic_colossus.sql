ALTER TABLE "share_grants" ADD COLUMN "patient_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "share_grants" ADD COLUMN "email_subject" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "share_grants" ADD COLUMN "note" text DEFAULT '' NOT NULL;