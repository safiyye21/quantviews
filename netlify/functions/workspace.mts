import type { Config, Context } from '@netlify/functions';
import { getUser } from '@netlify/identity';
import { and, asc, desc, eq } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { holdings, portfolios, trades } from '../../db/schema.js';
import { billingMode, getMembership, requirePremium } from '../lib/billing.js';
import { performanceByCurrency, portfolioSummaries } from '../lib/performance.js';
import { checkOrigin, failure, json, objectBody, RequestError, text } from '../lib/http.js';

const currencies = new Set(['USD', 'GBP', 'EUR', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD']);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function id(value: unknown) {
  if (typeof value !== 'string' || !uuid.test(value)) throw new RequestError(404, 'This record was not found.');
  return value;
}

function currency(value: unknown) {
  if (typeof value !== 'string' || !currencies.has(value)) throw new RequestError(400, 'Select a currency.');
  return value;
}

function symbol(value: unknown) {
  const ticker = text(value, 'symbol', 32).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.:/_-]*$/.test(ticker)) throw new RequestError(400, 'Enter a valid market symbol.');
  return ticker;
}

function amount(value: unknown, label: string, minimum = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > 1e9) {
    throw new RequestError(400, `Enter a valid ${label} up to 1 billion.`);
  }
  return Number(value.toFixed(8));
}

function date(value: unknown, label: string) {
  const input = text(value, label, 10);
  const time = Date.parse(input);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input) || !Number.isFinite(time)
      || new Date(time).toISOString().slice(0, 10) !== input || input < '1900-01-01' || input > '2100-12-31') {
    throw new RequestError(400, `Enter a valid ${label} between 1900 and 2100.`);
  }
  return input;
}

function tradeValues(body: Record<string, unknown>) {
  const side = body.side;
  if (side !== 'long' && side !== 'short') throw new RequestError(400, 'Select long or short.');
  return {
    side: side as 'long' | 'short', symbol: symbol(body.symbol), currency: currency(body.currency),
    closedOn: date(body.closedOn, 'closing date'), units: amount(body.units, 'number of units', 0.00000001),
    entry: amount(body.entry, 'entry price', 0.00000001), exit: amount(body.exit, 'exit price'),
    fees: amount(body.fees, 'round-trip fees'), notes: text(body.notes, 'trade notes', 1200, 0),
  };
}

function holdingValues(body: Record<string, unknown>) {
  return {
    symbol: symbol(body.symbol), units: amount(body.units, 'number of units', 0.00000001),
    cost: amount(body.cost, 'average cost'), mark: amount(body.mark, 'price'),
    markedOn: date(body.markedOn, 'price date'),
  };
}

function publicRecord<T extends { ownerId: string }>(record: T) {
  const { ownerId: _ownerId, ...fields } = record;
  return fields;
}

export default async (request: Request, context: Context) => {
  try {
    const method = request.method;
    if (method !== 'GET') checkOrigin(request);
    const user = await getUser();
    if (!user || !uuid.test(user.id)) return json({ error: 'Sign in to access your workspace.' }, 401);

    const { resource, record } = context.params;
    const ownerId = user.id;
    const db = database();
    if (method === 'GET' && !resource) {
      const membership = await getMembership(db, ownerId, billingMode(context));
      const terminal = new URL(request.url).searchParams.get('view') === 'terminal';
      const [tradeRows, portfolioRows, holdingRows] = await Promise.all([
        terminal ? [] : db.select().from(trades).where(eq(trades.ownerId, ownerId)).orderBy(desc(trades.closedOn), asc(trades.id)),
        membership.active ? db.select().from(portfolios).where(eq(portfolios.ownerId, ownerId)).orderBy(asc(portfolios.createdAt)) : [],
        membership.active ? db.select().from(holdings).where(eq(holdings.ownerId, ownerId)).orderBy(asc(holdings.symbol)) : [],
      ]);
      const valuations = portfolioSummaries(portfolioRows, holdingRows);
      if (terminal) return json({ membership: { active: membership.active, available: membership.available }, valuations });
      return json({
        membership,
        valuations,
        performance: membership.active ? performanceByCurrency(tradeRows) : [],
        trades: tradeRows.map(publicRecord),
        portfolios: portfolioRows.map(publicRecord),
        holdings: holdingRows.map(publicRecord),
      });
    }
    if (!['trades', 'portfolios', 'holdings'].includes(resource)) {
      return json({ error: 'This record was not found.' }, 404);
    }
    if (!(method === 'POST' && !record || (method === 'PATCH' || method === 'DELETE') && record)) {
      return json({ error: 'Method not allowed.' }, 405);
    }

    if (resource !== 'trades') requirePremium(await getMembership(db, ownerId, billingMode(context)));
    const body = method === 'DELETE' ? {} : await objectBody(request);
    let changed: { id: string }[];
    switch (resource) {
      case 'trades': {
        const owned = () => and(eq(trades.id, id(record)), eq(trades.ownerId, ownerId));
        if (method === 'POST') {
          changed = await db.insert(trades).values({ ...tradeValues(body), ownerId }).returning({ id: trades.id });
        } else if (method === 'PATCH') {
          changed = await db.update(trades).set(tradeValues(body)).where(owned()).returning({ id: trades.id });
        } else {
          changed = await db.delete(trades).where(owned()).returning({ id: trades.id });
        }
        break;
      }
      case 'portfolios': {
        const owned = () => and(eq(portfolios.id, id(record)), eq(portfolios.ownerId, ownerId));
        if (method === 'POST') {
          const name = text(body.name, 'portfolio name', 72);
          changed = await db.insert(portfolios).values({ name, currency: currency(body.currency), ownerId }).returning({ id: portfolios.id });
        } else if (method === 'PATCH') {
          changed = await db.update(portfolios).set({ name: text(body.name, 'portfolio name', 72) }).where(owned()).returning({ id: portfolios.id });
        } else {
          changed = await db.delete(portfolios).where(owned()).returning({ id: portfolios.id });
        }
        break;
      }
      default: {
        const owned = () => and(eq(holdings.id, id(record)), eq(holdings.ownerId, ownerId));
        if (method === 'POST') {
          const portfolioId = id(body.portfolioId);
          try {
            changed = await db.insert(holdings).values({ ...holdingValues(body), ownerId, portfolioId }).returning({ id: holdings.id });
          } catch (error) {
            const cause = error instanceof Error ? error.cause : undefined;
            if (cause && typeof cause === 'object' && 'code' in cause && cause.code === '23503') {
              throw new RequestError(404, 'This portfolio was not found.');
            }
            throw error;
          }
        } else if (method === 'PATCH') {
          changed = await db.update(holdings).set(holdingValues(body)).where(owned()).returning({ id: holdings.id });
        } else {
          changed = await db.delete(holdings).where(owned()).returning({ id: holdings.id });
        }
      }
    }
    if (!changed.length) throw new RequestError(404, 'This record was not found.');
    return json(changed[0], method === 'POST' ? 201 : 200);
  } catch (error) {
    return failure(error);
  }
};

export const config: Config = { path: ['/api/workspace', '/api/workspace/:resource', '/api/workspace/:resource/:record'] };
