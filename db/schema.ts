import { date, foreignKey, index, integer, numeric, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

const amount = (name: string) => numeric(name, { precision: 24, scale: 8, mode: 'number' });

export const trades = pgTable('trades', {
  id: uuid().defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull(),
  symbol: text().notNull(),
  side: text({ enum: ['long', 'short'] }).notNull(),
  currency: text().notNull(),
  closedOn: date('closed_on').notNull(),
  units: amount('units').notNull(),
  entry: amount('entry').notNull(),
  exit: amount('exit').notNull(),
  fees: amount('fees').notNull(),
  notes: text().notNull().default(''),
}, (table) => [index('trades_owner_closed_idx').on(table.ownerId, table.closedOn)]);

export const portfolios = pgTable('portfolios', {
  id: uuid().defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull(),
  name: text().notNull(),
  currency: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique('portfolios_id_owner_key').on(table.id, table.ownerId),
  index('portfolios_owner_idx').on(table.ownerId),
]);

export const holdings = pgTable('holdings', {
  id: uuid().defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id').notNull(),
  ownerId: uuid('owner_id').notNull(),
  symbol: text().notNull(),
  units: amount('units').notNull(),
  cost: amount('cost').notNull(),
  mark: amount('mark').notNull(),
  markedOn: date('marked_on').notNull(),
}, (table) => [
  foreignKey({
    name: 'holdings_portfolio_owner_fk',
    columns: [table.portfolioId, table.ownerId],
    foreignColumns: [portfolios.id, portfolios.ownerId],
  }).onDelete('cascade'),
  index('holdings_owner_portfolio_idx').on(table.ownerId, table.portfolioId),
]);

export const billingCustomers = pgTable('billing_customers', {
  ownerId: uuid('owner_id').notNull(),
  mode: text({ enum: ['live', 'test'] }).notNull(),
  customerId: text('customer_id').notNull(),
  checkoutAttempt: uuid('checkout_attempt').defaultRandom().notNull(),
}, (table) => [
  primaryKey({ columns: [table.ownerId, table.mode] }),
  unique('billing_customers_stripe_key').on(table.customerId, table.mode),
]);

export const watchlists = pgTable('watchlists', {
  id: uuid().defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull(),
  name: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique('watchlists_owner_key').on(table.id, table.ownerId),
  index('watchlists_owner_idx').on(table.ownerId),
]);

export const watchlistSymbols = pgTable('watchlist_symbols', {
  watchlistId: uuid('watchlist_id').notNull(),
  ownerId: uuid('owner_id').notNull(),
  symbol: text().notNull(),
}, (table) => [
  primaryKey({ columns: [table.watchlistId, table.symbol] }),
  foreignKey({
    name: 'watchlist_symbols_owner_fk',
    columns: [table.watchlistId, table.ownerId],
    foreignColumns: [watchlists.id, watchlists.ownerId],
  }).onDelete('cascade'),
  index('watchlist_symbols_owner_idx').on(table.ownerId),
]);

export const aiUsage = pgTable('ai_usage', {
  ownerId: uuid('owner_id').notNull(),
  day: date().notNull(),
  requests: integer().notNull(),
}, (table) => [
  primaryKey({ columns: [table.ownerId, table.day] }),
]);

export const priceAlerts = pgTable('price_alerts', {
  id: uuid().defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull(),
  symbol: text().notNull(),
  mic: text().notNull().default(''),
  direction: text({ enum: ['above', 'below'] }).notNull(),
  target: amount('target').notNull(),
  quoteCurrency: text('quote_currency').notNull(),
  lastPrice: amount('last_price').notNull(),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }).notNull(),
  lastAttemptedAt: timestamp('last_attempted_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  triggeredAt: timestamp('triggered_at', { withTimezone: true }),
  seenAt: timestamp('seen_at', { withTimezone: true }),
}, (table) => [
  index('price_alerts_owner_idx').on(table.ownerId),
  index('price_alerts_check_idx').on(table.triggeredAt, table.lastAttemptedAt, table.symbol, table.mic),
]);
