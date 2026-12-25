CREATE TABLE "holdings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"portfolio_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"units" numeric(24,8) NOT NULL,
	"cost" numeric(24,8) NOT NULL,
	"mark" numeric(24,8) NOT NULL,
	"marked_on" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portfolios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"currency" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolios_id_owner_key" UNIQUE("id","owner_id")
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"side" text NOT NULL,
	"currency" text NOT NULL,
	"closed_on" date NOT NULL,
	"units" numeric(24,8) NOT NULL,
	"entry" numeric(24,8) NOT NULL,
	"exit" numeric(24,8) NOT NULL,
	"fees" numeric(24,8) NOT NULL,
	"notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "holdings_owner_portfolio_idx" ON "holdings" ("owner_id","portfolio_id");--> statement-breakpoint
CREATE INDEX "portfolios_owner_idx" ON "portfolios" ("owner_id");--> statement-breakpoint
CREATE INDEX "trades_owner_closed_idx" ON "trades" ("owner_id","closed_on");--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_portfolio_owner_fk" FOREIGN KEY ("portfolio_id","owner_id") REFERENCES "portfolios"("id","owner_id") ON DELETE CASCADE;