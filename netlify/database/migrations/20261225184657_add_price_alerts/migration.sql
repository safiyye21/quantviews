CREATE TABLE "price_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"mic" text DEFAULT '' NOT NULL,
	"direction" text NOT NULL,
	"target" numeric(24,8) NOT NULL,
	"quote_currency" text NOT NULL,
	"last_price" numeric(24,8) NOT NULL,
	"last_checked_at" timestamp with time zone NOT NULL,
	"last_attempted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"triggered_at" timestamp with time zone,
	"seen_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "price_alerts_owner_idx" ON "price_alerts" ("owner_id");--> statement-breakpoint
CREATE INDEX "price_alerts_check_idx" ON "price_alerts" ("triggered_at","last_attempted_at","symbol","mic");