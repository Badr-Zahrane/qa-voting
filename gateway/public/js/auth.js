// #15 Presenter login (Zaighum) - remembers who is logged in, in this browser.
// The token is kept in localStorage and sent as "Authorization: Bearer <token>".
const AUTH_KEY = 'qa-presenter';

function getLogin() {
  try {
    const login = JSON.parse(localStorage.getItem(AUTH_KEY));
    return login && login.token ? login : null;
  } catch (err) {
    return null;
  }
}

function saveLogin(token, username) {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify({ token, username }));
  } catch (err) {
    // storage not available (private mode): the login only works until the page is closed
  }
}

function clearLogin() {
  try {
    localStorage.removeItem(AUTH_KEY);
  } catch (err) {
    // nothing to remove
  }
}

function authHeaders() {
  const login = getLogin();
  return login ? { Authorization: `Bearer ${login.token}` } : {};
}