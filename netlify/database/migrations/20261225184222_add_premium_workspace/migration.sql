CREATE TABLE "ai_usage" (
	"owner_id" uuid,
	"day" date,
	"requests" integer NOT NULL,
	CONSTRAINT "ai_usage_pkey" PRIMARY KEY("owner_id","day")
);
--> statement-breakpoint
CREATE TABLE "billing_customers" (
	"owner_id" uuid,
	"mode" text,
	"customer_id" text NOT NULL,
	"checkout_attempt" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "billing_customers_pkey" PRIMARY KEY("owner_id","mode"),
	CONSTRAINT "billing_customers_stripe_key" UNIQUE("customer_id","mode")
);
--> statement-breakpoint
CREATE TABLE "watchlist_symbols" (
	"watchlist_id" uuid,
	"owner_id" uuid NOT NULL,
	"symbol" text,
	CONSTRAINT "watchlist_symbols_pkey" PRIMARY KEY("watchlist_id","symbol")
);
--> statement-breakpoint
CREATE TABLE "watchlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watchlists_owner_key" UNIQUE("id","owner_id")
);
--> statement-breakpoint
CREATE INDEX "watchlist_symbols_owner_idx" ON "watchlist_symbols" ("owner_id");--> statement-breakpoint
CREATE INDEX "watchlists_owner_idx" ON "watchlists" ("owner_id");--> statement-breakpoint
ALTER TABLE "watchlist_symbols" ADD CONSTRAINT "watchlist_symbols_owner_fk" FOREIGN KEY ("watchlist_id","owner_id") REFERENCES "watchlists"("id","owner_id") ON DELETE CASCADE;