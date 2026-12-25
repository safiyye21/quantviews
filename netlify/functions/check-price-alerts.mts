import type { Config } from '@netlify/functions';
import { and, asc, eq, isNull, lt, sql } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { priceAlerts } from '../../db/schema.js';
import { quoteSettings, twelveDataQuote } from '../lib/quotes.js';

export default async () => {
  const key = quoteSettings();
  if (!key) return;
  const db = database();
  const started = new Date();
  const dueBefore = new Date(started.getTime() - 4 * 60_000);
  const due = and(isNull(priceAlerts.triggeredAt), lt(priceAlerts.lastAttemptedAt, dueBefore));
  const oldest = sql<Date>`min(${priceAlerts.lastAttemptedAt})`;
  const markets = await db.select({ symbol: priceAlerts.symbol, mic: priceAlerts.mic })
    .from(priceAlerts).where(due).groupBy(priceAlerts.symbol, priceAlerts.mic).orderBy(asc(oldest)).limit(2);

  await Promise.all(markets.map(async (market) => {
    const pending = and(due, eq(priceAlerts.symbol, market.symbol), eq(priceAlerts.mic, market.mic));
    const claimed = await db.update(priceAlerts).set({ lastAttemptedAt: started }).where(pending)
      .returning({ id: priceAlerts.id });
    if (!claimed.length) return;

    try {
      const quote = await twelveDataQuote(market, key);
      await db.update(priceAlerts).set({
        lastPrice: quote.price,
        lastCheckedAt: quote.at,
        triggeredAt: sql`case
          when ${priceAlerts.direction} = 'above' and ${quote.price}::numeric >= ${priceAlerts.target} then ${quote.at.toISOString()}::timestamptz
          when ${priceAlerts.direction} = 'below' and ${quote.price}::numeric <= ${priceAlerts.target} then ${quote.at.toISOString()}::timestamptz
          else null end`,
      }).where(and(
        eq(priceAlerts.symbol, market.symbol), eq(priceAlerts.mic, market.mic), eq(priceAlerts.quoteCurrency, quote.currency),
        eq(priceAlerts.lastAttemptedAt, started), isNull(priceAlerts.triggeredAt),
      ));
    } catch (error) {
      console.warn('Scheduled Twelve Data quote was unavailable.', error instanceof Error ? error.name : 'unknown');
    }
  }));
};

export const config: Config = { schedule: '*/5 * * * *' };
