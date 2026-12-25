import { clearWorkspace, loadWorkspace } from './pro-workspace.js?v=5';

import { api, notify } from './pro-api.js?v=1';
const accountPanel = document.querySelector('#account-panel');
const accountBar = document.querySelector('#account-bar');
const workspace = document.querySelector('#pro-workspace');
const form = document.querySelector('#account-form');
const email = form.elements.email;
const password = form.elements.password;
const submit = document.querySelector('#account-submit');
const actions = document.querySelectorAll('[data-auth]');
const accountLabels = {
  login: 'Sign in',
  signup: 'Create an account',
  'request-recovery': 'Send reset link',
  recover: 'Set new password',
  invite: 'Accept invitation',
};
let mode = 'login';
let callbackToken;

function setMode(next) {
  mode = next;
  password.value = '';
  email.disabled = next === 'recover' || next === 'invite';
  password.disabled = next === 'request-recovery';
  document.querySelector('#email-field').hidden = email.disabled;
  document.querySelector('#password-field').hidden = password.disabled;
  password.minLength = next === 'login' ? 1 : 8;
  password.autocomplete = next === 'login' ? 'current-password' : 'new-password';
  document.querySelector('#account-heading').textContent = accountLabels[next];
  submit.textContent = accountLabels[next];
  for (const action of actions) {
    action.hidden = action.dataset.auth === 'login' ? next === 'login' : next !== 'login';
  }
  if (next !== 'recover' && next !== 'invite') callbackToken = undefined;
}

function showSignedOut() {
  clearWorkspace();
  workspace.hidden = true;
  accountBar.hidden = true;
  accountPanel.hidden = false;
}

async function restore() {
  let account = await api('account');
  if (account.refreshed) account = await api('account');
  if (!account.user) {
    showSignedOut();
    return;
  }
  document.querySelector('#account-email').textContent = account.user.email ?? 'Signed in';
  accountPanel.hidden = true;
  accountBar.hidden = false;
  await loadWorkspace();
  workspace.hidden = false;
}

async function start() {
  try {
    const fragment = new URLSearchParams(location.hash.slice(1));
    for (const [key, action] of Object.entries({ confirmation_token: 'confirm', recovery_token: 'recover', invite_token: 'invite' })) {
      const token = fragment.get(key);
      if (!token) continue;
      history.replaceState(null, '', location.pathname + location.search);
      showSignedOut();
      if (action === 'confirm') {
        const result = await api('account', 'POST', { action, token });
        notify(result.message);
      } else {
        callbackToken = token;
        setMode(action);
        notify('');
      }
      return;
    }
    setMode('login');
    await restore();
    const billing = new URLSearchParams(location.search).get('billing');
    if (billing) {
      history.replaceState(null, '', location.pathname + location.hash);
      notify(billing === 'success'
        ? 'Subscriptions are paused. Your saved workspace is available without a membership.'
        : 'Subscriptions are paused. Sign in to use the free workspace.');
    } else {
      notify('');
    }
  } catch (error) {
    if (accountBar.hidden) showSignedOut();
    notify(error.message, true);
  }
}

for (const action of actions) {
  action.addEventListener('click', () => {
    setMode(action.dataset.auth);
    notify('');
    (email.disabled ? password : email).focus();
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submit.disabled = true;
  notify('');
  try {
    const response = await api('account', 'POST', {
      action: mode,
      email: email.disabled ? undefined : email.value,
      password: password.disabled ? undefined : password.value,
      token: callbackToken,
    });
    setMode('login');
    if (response.signedIn) await restore();
    if (response.message) notify(response.message);
  } catch (error) {
    notify(error.message, true);
  } finally {
    submit.disabled = false;
  }
});

document.querySelector('#google-sign-in').addEventListener('click', () => {
  window.location.assign('/.netlify/identity/authorize?provider=google&invite_token=');
});

document.querySelector('#sign-out').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api('account', 'POST', { action: 'logout' });
    setMode('login');
    form.reset();
    showSignedOut();
    notify('Signed out.');
  } catch (error) {
    notify(error.message, true);
  } finally {
    button.disabled = false;
  }
});

workspace.addEventListener('session-expired', () => {
  setMode('login');
  showSignedOut();
  notify('Your session expired. Sign in to continue.', true);
});

start();
