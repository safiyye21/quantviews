const status = document.querySelector('#status');

export function notify(message, isError = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', isError);
}

export async function api(path, method = 'GET', body) {
  const options = { method, cache: 'no-store' };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }
  const response = await fetch('/api/' + path, options);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error ?? 'Could not reach QuantView. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}
