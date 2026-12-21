// #15 Presenter login (Zaighum) - home page: shows who is logged in.
// Logging in is optional: "Create session" works for everybody. A logged-in presenter
// finds the sessions of the account in "Past sessions" (#16), also on another device.
// Needs auth.js and home.js (loaded before this file). Everything is inside a function,
// so no name can clash with home.js.
(function () {
  const prompt = document.getElementById('login-prompt');
  const bar = document.getElementById('presenter-bar');
  const nameEl = document.getElementById('presenter-name');
  const logoutBtn = document.getElementById('logout-btn');
  if (!prompt || !bar || !nameEl || !logoutBtn) return;

  function showLoggedIn(username) {
    nameEl.textContent = username;
    bar.hidden = false;
    prompt.hidden = true;
  }

  function showLoggedOut() {
    bar.hidden = true;
    prompt.hidden = false;
  }

  // Adds the sessions saved on the account to the history kept in this browser
  async function addMySessionsToHistory() {
    if (typeof getStoredSessions !== 'function' || typeof saveStoredSession !== 'function') return;

    const res = await fetch('/api/presenters/me/sessions', { headers: authHeaders() });
    if (!res.ok) return;

    const known = new Set(getStoredSessions().map((s) => s.code));
    const missing = (await res.json()).filter((s) => !known.has(s.code));
    if (missing.length === 0) return;

    // the list comes newest first and saveStoredSession puts each one on top
    missing.reverse().forEach((s) => saveStoredSession(s.code, s.presenterKey));
    if (typeof loadSessionHistory === 'function') loadSessionHistory();
  }

  async function checkLogin() {
    const login = getLogin();
    if (!login) return showLoggedOut();

    showLoggedIn(login.username); // right away, then confirm with the server
    try {
      const res = await fetch('/api/presenters/me', { headers: authHeaders() });
      if (res.status === 401) {
        clearLogin(); // the token expired or was removed
        return showLoggedOut();
      }
      if (res.ok) await addMySessionsToHistory();
    } catch (err) {
      // server not reachable: keep what we know
    }
  }

  logoutBtn.addEventListener('click', async () => {
    try {
      await fetch('/api/presenters/logout', { method: 'POST', headers: authHeaders() });
    } catch (err) {
      // even if the server cannot be reached, forget the login in this browser
    }
    clearLogin();
    showLoggedOut();
  });

  checkLogin();
})();