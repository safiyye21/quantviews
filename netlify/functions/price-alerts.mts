import type { Config, Context } from '@netlify/functions';
import { getUser } from '@netlify/identity';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { priceAlerts } from '../../db/schema.js';
import { billingMode, getMembership, requirePremium } from '../lib/billing.js';
import { checkOrigin, failure, json, objectBody, RequestError, text } from '../lib/http.js';
import { matchesAlert, quoteSettings, twelveDataQuote } from '../lib/quotes.js';

export default async (request: Request, context: Context) => {
  try {
    if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    if (request.method === 'POST') checkOrigin(request);
    const user = await getUser();
    if (!user?.id) return json({ error: 'Sign in to manage price alerts.' }, 401);

    const db = database();
    requirePremium(await getMembership(db, user.id, billingMode(context)));
    const key = quoteSettings();

    if (request.method === 'GET') {
      const records = await db.select({
        id: priceAlerts.id, symbol: priceAlerts.symbol, mic: priceAlerts.mic, direction: priceAlerts.direction,
        target: priceAlerts.target, quoteCurrency: priceAlerts.quoteCurrency, lastPrice: priceAlerts.lastPrice,
        lastCheckedAt: priceAlerts.lastCheckedAt, triggeredAt: priceAlerts.triggeredAt, seenAt: priceAlerts.seenAt,
      }).from(priceAlerts).where(eq(priceAlerts.ownerId, user.id)).orderBy(desc(priceAlerts.createdAt));
      return json({ available: Boolean(key), scheduled: billingMode(context) === 'live', records });
    }

    const body = await objectBody(request);
    if (body.action === 'create') {
      if (!key) throw new RequestError(503, 'Twelve Data is unavailable in this environment.');
      const symbol = text(body.symbol, 'symbol', 32).toUpperCase();
      const mic = text(body.mic, 'exchange code', 4, 0).toUpperCase();
      const { target, direction } = body;
      if (!/^[A-Z0-9][A-Z0-9./-]{0,31}$/.test(symbol) || (mic && !/^[A-Z0-9]{4}$/.test(mic))) {
        throw new RequestError(400, 'Enter a Twelve Data symbol and an optional four-character exchange code.');
      }
      if (typeof target !== 'number' || !Number.isFinite(target) || target < 0.00000001 || target > 1e12
          || direction !== 'above' && direction !== 'below') {
        throw new RequestError(400, 'Enter a positive target and choose an alert direction.');
      }
      const threshold = Number(target.toFixed(8));
      const quote = await twelveDataQuote({ symbol, mic }, key);
      await db.insert(priceAlerts).values({
        ownerId: user.id, symbol, mic, direction, target: threshold, quoteCurrency: quote.currency,
        lastCheckedAt: quote.at, lastAttemptedAt: quote.at, lastPrice: quote.price,
        triggeredAt: matchesAlert(direction, threshold, quote.price) ? quote.at : null,
      });
      return json({ saved: true }, 201);
    }

    const id = text(body.id, 'price alert', 36);
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw new RequestError(404, 'This alert was not found.');
    const owned = and(eq(priceAlerts.id, id), eq(priceAlerts.ownerId, user.id));
    if (body.action === 'delete') {
      const changed = await db.delete(priceAlerts).where(owned).returning({ id: priceAlerts.id });
      if (!changed.length) throw new RequestError(404, 'This alert was not found.');
    } else if (body.action === 'seen') {
      await db.update(priceAlerts).set({ seenAt: new Date() }).where(and(owned, isNotNull(priceAlerts.triggeredAt)));
    } else {
      throw new RequestError(400, 'Choose a price alert action.');
    }
    return json({ saved: true });
  } catch (error) {
    return failure(error);
  }
};

export const config: Config = { path: '/api/price-alerts' };
