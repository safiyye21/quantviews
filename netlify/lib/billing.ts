import Stripe from 'stripe';
import { and, eq } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { billingCustomers } from '../../db/schema.js';
import { RequestError } from './http.js';

type Db = ReturnType<typeof database>;
export type BillingMode = 'live' | 'test';

export function billingSettings(mode: BillingMode) {
  const key = Netlify.env.get('STRIPE_SECRET_KEY');
  if (!key || !key.startsWith('sk_' + mode + '_') && !key.startsWith('rk_' + mode + '_')) return null;
  return { stripe: new Stripe(key, { maxNetworkRetries: 1, timeout: 8000 }), mode };
}

const planName = 'QUANTVIEW Premium Elite';
const planKey = 'quantview_premium_elite_gbp_monthly';

type Settings = NonNullable<ReturnType<typeof billingSettings>>;

export function billingMode(context: { deploy: { context?: string } }): BillingMode {
  return context.deploy.context === 'production' ? 'live' : 'test';
}

export function customerWhere(ownerId: string, mode: BillingMode) {
  return and(eq(billingCustomers.ownerId, ownerId), eq(billingCustomers.mode, mode));
}

export async function billingCustomer(db: Db, ownerId: string, mode: BillingMode) {
  const [customer] = await db.select().from(billingCustomers).where(customerWhere(ownerId, mode));
  return customer;
}

export async function findPlanSubscription(settings: Settings, customerId: string) {
  const subscriptions = await settings.stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
  const plan = subscriptions.data.filter(subscription =>
    subscription.metadata.quantview_plan === planKey ||
    subscription.items.data.some(item => item.price.lookup_key === planKey));
  const states: Stripe.Subscription.Status[] = ['trialing', 'active', 'past_due', 'unpaid', 'paused', 'incomplete'];
  return states.map(state => plan.find(subscription => subscription.status === state)).find(Boolean);
}

function matchesPrice(price: Stripe.Price, mode: BillingMode) {
  return price.active && price.unit_amount === 999 && price.currency === 'gbp'
    && price.recurring?.interval === 'month' && price.recurring.interval_count === 1
    && price.recurring.usage_type === 'licensed' && price.livemode === (mode === 'live');
}

export async function checkoutPrice(settings: Settings) {
  const { stripe, mode } = settings;
  const listed = await stripe.prices.list({ lookup_keys: [planKey], limit: 1 });
  const [known] = listed.data;
  if (known) {
    if (!matchesPrice(known, mode)) throw new RequestError(503, 'Stripe does not have the expected £9.99 monthly price.');
    return known.id;
  }

  const products = await stripe.products.search({ query: "active:'true' AND name:'QUANTVIEW Premium Elite'", limit: 20 });
  let product = products.data.find(item => item.name.trim().replace(/\s+/g, ' ').toLowerCase() === planName.toLowerCase());
  if (!product) {
    product = await stripe.products.create({ name: planName, id: 'quantview_premium_elite' }, {
      idempotencyKey: 'quantview-premium-elite-product',
    }).catch(async (error: unknown) => {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.code === 'resource_already_exists') {
        return stripe.products.retrieve('quantview_premium_elite');
      }
      throw error;
    });
  }
  if (!product.active || product.name.trim().replace(/\s+/g, ' ').toLowerCase() !== planName.toLowerCase()) {
    throw new RequestError(503, 'The Stripe product does not match Premium Elite.');
  }
  const prices = await stripe.prices.list({ product: product.id, active: true, currency: 'gbp', type: 'recurring', limit: 100 });
  const matching = prices.data.find(price => matchesPrice(price, mode) && !price.lookup_key);
  if (matching) return matching.id;
  const created = await stripe.prices.create({
    product: product.id, currency: 'gbp', unit_amount: 999, recurring: { interval: 'month' }, lookup_key: planKey,
  }, { idempotencyKey: planKey + '-price' });
  return created.id;
}

export function planMetadata() {
  return { quantview_plan: planKey };
}

export function hasAccess(subscription?: Stripe.Subscription) {
  return subscription?.status === 'active' || subscription?.status === 'trialing';
}

export async function getMembership(db: Db, ownerId: string, mode: BillingMode) {
  const settings = billingSettings(mode);
  if (!settings) return { available: false, active: false, canManage: false };
  try {
    const customer = await billingCustomer(db, ownerId, mode);
    const subscription = customer && await findPlanSubscription(settings, customer.customerId);
    return {
      available: true, active: hasAccess(subscription), canManage: Boolean(subscription),
      status: subscription?.status, endsAt: subscription?.cancel_at,
      cancelScheduled: Boolean(subscription?.cancel_at_period_end || subscription?.cancel_at),
    };
  } catch {
    return { available: false, active: false, canManage: false };
  }
}

export function requirePremium(membership: Awaited<ReturnType<typeof getMembership>>) {
  if (!membership.available) throw new RequestError(503, 'Premium membership could not be checked.');
  if (!membership.active) throw new RequestError(403, 'This feature requires Premium Elite.');
}
