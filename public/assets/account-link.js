(() => {
  const fragment = window.location.hash;
  const params = new URLSearchParams(fragment.slice(1));
  if (['confirmation_token', 'recovery_token', 'invite_token', 'access_token', 'email_change_token'].some(name => params.has(name))) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
    window.location.replace('/pro/' + fragment);
  }
})();
