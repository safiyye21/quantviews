import type { Config, Context } from '@netlify/functions';
import { getUser } from '@netlify/identity';
import OpenAI from 'openai';
import { and, eq, lt, sql } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { aiUsage, trades } from '../../db/schema.js';
import { billingMode, getMembership, requirePremium } from '../lib/billing.js';
import { checkOrigin, failure, json, objectBody, RequestError, text } from '../lib/http.js';
import { tradeProfit } from '../lib/performance.js';

export default async (request: Request, context: Context) => {
  try {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    checkOrigin(request);
    const user = await getUser();
    if (!user?.id) return json({ error: 'Sign in to review a trade.' }, 401);
    const db = database();
    requirePremium(await getMembership(db, user.id, billingMode(context)));

    const body = await objectBody(request);
    const id = text(body.id, 'trade', 36);
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw new RequestError(400, 'Choose a closed trade.');
    const [trade] = await db.select().from(trades).where(and(eq(trades.id, id), eq(trades.ownerId, user.id)));
    if (!trade) throw new RequestError(404, 'This trade was not found.');
    const day = new Date().toISOString().slice(0, 10);
    const usage = await db.insert(aiUsage).values({ ownerId: user.id, day, requests: 1 })
      .onConflictDoUpdate({
        target: [aiUsage.ownerId, aiUsage.day],
        set: { requests: sql`${aiUsage.requests} + 1` },
        setWhere: lt(aiUsage.requests, 5),
      }).returning({ count: aiUsage.requests });
    if (!usage.length) throw new RequestError(429, 'You have used today’s five AI reviews. Reviews reset at midnight UTC.');

    const ai = new OpenAI({ timeout: 20000, maxRetries: 0 });
    const result = await ai.responses.create({
      model: 'gpt-6.1-sol',
      store: false,
      max_output_tokens: 650,
      instructions: 'Review a completed trade after the fact in plain English. Use only the provided trade data. Explain how direction, price movement and fees affected the realised result, then give two concrete process-review questions. Do not suggest a purchase, sale, price target, or future position. Do not infer facts about the person, their account, or the market.',
      input: JSON.stringify({
        direction: trade.side, currency: trade.currency, units: trade.units,
        entry: trade.entry, exit: trade.exit, fees: trade.fees, netResult: tradeProfit(trade),
      }),
    });
    if (!result.output_text) throw new RequestError(503, 'No review was returned. Please try again.');
    return json({ review: result.output_text });
  } catch (error) {
    return failure(error);
  }
};

export const config: Config = { path: '/api/trade-review' };
