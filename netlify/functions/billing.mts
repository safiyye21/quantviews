import type { Config } from '@netlify/functions';
import { json } from '../lib/http.js';

export default async () => json({ error: 'Subscriptions are not offered.' }, 410);

export const config: Config = { path: '/api/billing' };
