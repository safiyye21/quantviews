import type { Config, Context } from '@netlify/functions';
import { getUser } from '@netlify/identity';
import { and, asc, eq } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { watchlists, watchlistSymbols } from '../../db/schema.js';
import { billingMode, getMembership, requirePremium } from '../lib/billing.js';
import { checkOrigin, failure, json, objectBody, RequestError, text } from '../lib/http.js';

export default async (request: Request, context: Context) => {
  try {
    if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    if (request.method === 'POST') checkOrigin(request);
    const user = await getUser();
    if (!user?.id) return json({ error: 'Sign in to access watchlists.' }, 401);
    const db = database();
    requirePremium(await getMembership(db, user.id, billingMode(context)));

    if (request.method === 'GET') {
      const [lists, symbols] = await Promise.all([
        db.select({ id: watchlists.id, name: watchlists.name }).from(watchlists)
          .where(eq(watchlists.ownerId, user.id)).orderBy(asc(watchlists.createdAt)),
        db.select({ watchlistId: watchlistSymbols.watchlistId, symbol: watchlistSymbols.symbol })
          .from(watchlistSymbols).where(eq(watchlistSymbols.ownerId, user.id)).orderBy(asc(watchlistSymbols.symbol)),
      ]);
      return json({ lists, symbols });
    }

    const body = await objectBody(request);
    if (body.action === 'create') {
      await db.insert(watchlists).values({ ownerId: user.id, name: text(body.name, 'watchlist name', 72) });
      return json({ saved: true });
    }
    const id = text(body.id, 'watchlist', 36);
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
      throw new RequestError(400, 'Choose a watchlist.');
    }
    const owned = and(eq(watchlists.id, id), eq(watchlists.ownerId, user.id));
    if (body.action === 'delete' || body.action === 'rename') {
      const changed = body.action === 'delete'
        ? await db.delete(watchlists).where(owned).returning({ id: watchlists.id })
        : await db.update(watchlists).set({ name: text(body.name, 'watchlist name', 72) })
          .where(owned).returning({ id: watchlists.id });
      if (!changed.length) throw new RequestError(404, 'This watchlist was not found.');
      return json({ saved: true });
    }
    if (body.action !== 'add' && body.action !== 'remove') throw new RequestError(400, 'Choose a watchlist action.');
    const symbol = text(body.symbol, 'exchange and symbol', 40).toUpperCase();
    if (!/^[A-Z0-9._-]+:[A-Z0-9._-]+$/.test(symbol)) {
      throw new RequestError(400, 'Use an exchange and symbol, such as NASDAQ:AAPL.');
    }
    if (body.action === 'remove') {
      await db.delete(watchlistSymbols).where(and(eq(watchlistSymbols.watchlistId, id),
        eq(watchlistSymbols.ownerId, user.id), eq(watchlistSymbols.symbol, symbol)));
    } else {
      const [list] = await db.select({ id: watchlists.id }).from(watchlists).where(owned);
      if (!list) throw new RequestError(404, 'This watchlist was not found.');
      await db.insert(watchlistSymbols).values({ watchlistId: id, ownerId: user.id, symbol }).onConflictDoNothing();
    }
    return json({ saved: true });
  } catch (error) {
    return failure(error);
  }
};

export const config: Config = { path: '/api/watchlists' };
