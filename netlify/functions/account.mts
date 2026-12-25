import type { Config } from '@netlify/functions';
import {
  acceptInvite, AuthError, confirmEmail, getUser, login, logout,
  refreshSession, recoverPassword, requestPasswordRecovery, signup,
} from '@netlify/identity';
import { checkOrigin, failure, json, objectBody, RequestError, text } from '../lib/http.js';

function password(value: unknown, min: number) {
  if (typeof value !== 'string' || value.length < min || value.length > 128) {
    throw new RequestError(400, min === 1 ? 'Enter your password.' : 'Use a password with at least 8 characters.');
  }
  return value;
}

function accountEmail(value: unknown) {
  const email = text(value, 'email address', 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError(400, 'Enter a valid email address.');
  return email;
}

export default async (request: Request) => {
  try {
    if (request.method === 'GET') {
      const refreshed = await refreshSession().catch(() => null);
      if (refreshed) return json({ refreshed: true });
      const user = await getUser();
      return json({ user: user ? { email: user.email } : null });
    }
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

    checkOrigin(request);
    const body = await objectBody(request);
    switch (body.action) {
      case 'login':
        await login(accountEmail(body.email), password(body.password, 1));
        return json({ signedIn: true });
      case 'signup': {
        const user = await signup(accountEmail(body.email), password(body.password, 8));
        return json({ signedIn: Boolean(user.confirmedAt), message: 'Check your email for a confirmation link.' });
      }
      case 'logout':
        await logout();
        return json({ signedIn: false });
      case 'request-recovery':
        try {
          await requestPasswordRecovery(accountEmail(body.email));
        } catch (error) {
          if (!(error instanceof AuthError) || error.status !== 404) throw error;
        }
        return json({ message: 'If that address has an account, check its inbox for a reset link.' });
      case 'confirm':
        await confirmEmail(text(body.token, 'confirmation link', 2048));
        return json({ message: 'Email confirmed. You can now sign in.' });
      case 'recover':
        await recoverPassword(text(body.token, 'reset link', 2048), password(body.password, 8));
        return json({ message: 'Password updated. You can now sign in.' });
      case 'invite':
        await acceptInvite(text(body.token, 'invite link', 2048), password(body.password, 8));
        return json({ message: 'Invite accepted. You can now sign in.' });
      default:
        return json({ error: 'Choose an account action.' }, 400);
    }
  } catch (error) {
    if (error instanceof AuthError) {
      const messages: Record<number, string> = {
        400: 'Check your details, or request a new email link.',
        401: 'Check your sign-in details, or request a new email link.',
        403: 'Confirm your email first or check whether you have an invitation.',
        404: 'This link is no longer available.',
        422: 'Check your details and choose a password with at least 8 characters.',
        429: 'Too many requests. Please wait a few minutes before trying again.',
      };
      if (error.status && messages[error.status]) return json({ error: messages[error.status] }, error.status);
    }
    return failure(error);
  }
};

export const config: Config = { path: '/api/account' };
