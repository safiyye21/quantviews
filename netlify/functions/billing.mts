import type { Config, Context } from '@netlify/functions';
import { getUser } from '@netlify/identity';
import { and, eq } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { billingCustomers } from '../../db/schema.js';
import { billingCustomer, billingMode, billingSettings, checkoutPrice, customerWhere, findPlanSubscription, hasAccess, planMetadata } from '../lib/billing.js';
import { checkOrigin, failure, json, objectBody, RequestError } from '../lib/http.js';

export default async (request: Request, context: Context) => {
  try {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    checkOrigin(request);
    const user = await getUser();
    if (!user?.id || !user.email) return json({ error: 'Sign in to manage membership.' }, 401);
    const { action } = await objectBody(request);
    const mode = billingMode(context);
    const settings = billingSettings(mode);
    if (!settings) throw new RequestError(503, 'Stripe checkout is unavailable in this environment.');
    const { stripe } = settings;
    const db = database();
    let customer = await billingCustomer(db, user.id, mode);

    if (action === 'checkout') {
      if (!customer) {
        const created = await stripe.customers.create({
          email: user.email, metadata: { quantview_user: user.id },
        }, { idempotencyKey: 'quantview-customer-' + user.id });
        await db.insert(billingCustomers).values({ ownerId: user.id, mode, customerId: created.id })
          .onConflictDoNothing({ target: [billingCustomers.ownerId, billingCustomers.mode] });
        customer = await billingCustomer(db, user.id, mode);
      }
      if (!customer) throw new RequestError(503, 'The Stripe customer record could not be saved.');
      if (await findPlanSubscription(settings, customer.customerId)) {
        throw new RequestError(409, 'There is already a Stripe subscription for this account. Refresh membership and manage it here.');
      }

      const priceId = await checkoutPrice(settings);
      const returnUrl = mode === 'live' ? 'https://quantview.co.uk/pro/' : new URL('/pro/', request.url).href;
      const createSession = (attempt: string) => stripe.checkout.sessions.create({
        mode: 'subscription', customer: customer.customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        client_reference_id: user.id,
        subscription_data: { metadata: planMetadata() },
        success_url: returnUrl + '?billing=success#membership',
        cancel_url: returnUrl + '#membership',
      }, { idempotencyKey: 'quantview-checkout-' + attempt });

      const open = await stripe.checkout.sessions.list({ customer: customer.customerId, status: 'open', limit: 100 });
      const existing = open.data.find(session => session.mode === 'subscription' && session.url);
      if (existing) return json({ url: existing.url });

      let session = await createSession(customer.checkoutAttempt);
      if (session.status === 'expired') {
        const [rotated] = await db.update(billingCustomers).set({ checkoutAttempt: crypto.randomUUID() })
          .where(and(customerWhere(user.id, mode), eq(billingCustomers.checkoutAttempt, customer.checkoutAttempt)))
          .returning();
        const next = rotated ?? await billingCustomer(db, user.id, mode);
        if (!next) throw new RequestError(503, 'Could not restart Stripe Checkout.');
        session = await createSession(next.checkoutAttempt);
      }
      if (session.status !== 'open' || !session.url) {
        throw new RequestError(409, 'Stripe is processing this checkout. Refresh membership in a moment.');
      }
      return json({ url: session.url });
    }

    if (action !== 'cancel' && action !== 'resume' && action !== 'portal') {
      throw new RequestError(400, 'Choose a billing action.');
    }
    if (!customer) throw new RequestError(404, 'There is no Stripe subscription for this account.');
    const subscription = await findPlanSubscription(settings, customer.customerId);
    if (!subscription) throw new RequestError(404, 'There is no current Stripe subscription.');
    if (action === 'portal') {
      const returnUrl = mode === 'live' ? 'https://quantview.co.uk/pro/' : new URL('/pro/', request.url).href;
      const session = await stripe.billingPortal.sessions.create({
        customer: customer.customerId, return_url: returnUrl + '#membership',
      });
      return json({ url: session.url });
    }
    if (!hasAccess(subscription) && subscription.status !== 'past_due') {
      throw new RequestError(409, 'Manage this subscription in the Stripe billing portal.');
    }
    await stripe.subscriptions.update(subscription.id, action === 'cancel'
      ? { cancel_at_period_end: true }
      : subscription.cancel_at_period_end ? { cancel_at_period_end: false } : { cancel_at: '' });
    return json({ saved: true });
  } catch (error) {
    return failure(error);
  }
};

export const config: Config = { path: '/api/billing' };
