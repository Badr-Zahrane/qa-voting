// Automated API tests for #15 Presenter login (node:test, no extra dependencies).
// Same style as api.test.js: its own port and a fresh, temporary database.
// Run: npm test   (inside qa-service/)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3902;
const BASE = `http://localhost:${PORT}/api`;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-login-test-'));
let server;

before(async () => {
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(tmpDir, 'test.sqlite'),
           AI_SERVICE_URL: 'http://localhost:1' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('qa-service did not start');
});

after(async () => {
  // Wait until the service has really stopped: on Windows the database files stay
  // locked until then and deleting the temporary folder would fail (EPERM).
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    server.kill();
    await stopped;
  }
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // a temporary folder that cannot be removed must not make the tests fail
  }
});

const post = (url, body, token) => fetch(`${BASE}${url}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});
const get = (url, token) => fetch(`${BASE}${url}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const register = async (username, password = 'password123') => (await post('/presenters/register', { username, password })).json();

test('#15 register, wrong data is refused, usernames are unique', async () => {
  assert.equal((await post('/presenters/register', { username: 'ab', password: 'password123' })).status, 400);
  assert.equal((await post('/presenters/register', { username: 'prof.rossi', password: 'short' })).status, 400);

  const ok = await post('/presenters/register', { username: 'prof.rossi', password: 'password123' });
  assert.equal(ok.status, 201);
  const body = await ok.json();
  assert.equal(body.username, 'prof.rossi');
  assert.ok(body.token);

  assert.equal((await post('/presenters/register', { username: 'PROF.ROSSI', password: 'otherpass123' })).status, 409);
});

test('#15 login: right password works, wrong one gets the same answer as an unknown user', async () => {
  await register('prof.bianchi');
  const wrong = await post('/presenters/login', { username: 'prof.bianchi', password: 'wrong-password' });
  const unknown = await post('/presenters/login', { username: 'nobody', password: 'wrong-password' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(await wrong.json(), await unknown.json()); // does not reveal which usernames exist

  const ok = await post('/presenters/login', { username: 'Prof.Bianchi', password: 'password123' }); // case-insensitive name
  assert.equal(ok.status, 200);
  assert.ok((await ok.json()).token);
});

test('#15 /me needs a valid token and logout invalidates it', async () => {
  const { token } = await register('prof.verdi');
  assert.equal((await get('/presenters/me')).status, 401);
  assert.equal((await get('/presenters/me', 'made-up-token')).status, 401);

  const me = await get('/presenters/me', token);
  assert.equal(me.status, 200);
  assert.equal((await me.json()).username, 'prof.verdi');

  assert.equal((await post('/presenters/logout', null, token)).status, 204);
  assert.equal((await get('/presenters/me', token)).status, 401);
});

test('#15 login is optional: a session can be created without an account', async () => {
  const res = await post('/sessions');
  assert.equal(res.status, 201);
  const s = await res.json();
  assert.match(s.code, /^[A-Z0-9]{4}$/);
  assert.ok(s.presenterKey);

  // a wrong or expired token does not block the creation either
  assert.equal((await post('/sessions', null, 'made-up-token')).status, 201);
});

test('#15 sessions created while logged in are listed for that presenter only', async () => {
  const a = await register('presenter.a');
  const b = await register('presenter.b');

  const mine = await (await post('/sessions', null, a.token)).json();
  await post('/sessions'); // anonymous session: belongs to nobody
  await post('/sessions', null, b.token);

  assert.equal((await get('/presenters/me/sessions')).status, 401);

  const list = await (await get('/presenters/me/sessions', a.token)).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].code, mine.code);
  assert.equal(list[0].presenterKey, mine.presenterKey); // so the presenter view opens on another device
  assert.equal(list[0].closed, false);
});

test('#15 too many wrong passwords are blocked for a while', async () => {
  await register('prof.neri');
  let last;
  for (let i = 0; i < 11; i++) {
    last = await post('/presenters/login', { username: 'prof.neri', password: `wrong-attempt-${i}` });
  }
  assert.equal(last.status, 429);
  // another account is not affected
  await register('prof.gialli');
  assert.equal((await post('/presenters/login', { username: 'prof.gialli', password: 'password123' })).status, 200);
});

// ---- "the only one managing my sessions": owner check on the presenter actions ----
const ask = (code, text) => post(`/sessions/${code}/questions`, { text });
const withKey = (key, token) => ({ 'Content-Type': 'application/json', 'X-Presenter-Key': key, ...(token ? { Authorization: `Bearer ${token}` } : {}) });
const answered = (code, id, key, token) => fetch(`${BASE}/sessions/${code}/questions/${id}/answered`,
  { method: 'PATCH', headers: withKey(key, token), body: JSON.stringify({ answered: true }) });

test('#15 a session of a logged-in presenter can be managed only by that presenter', async () => {
  const owner = await register('owner.one');
  const other = await register('owner.two');
  const { code, presenterKey } = await (await post('/sessions', null, owner.token)).json();
  const q = await (await ask(code, 'Who manages this?')).json();

  // the key alone is not enough any more: login required (401)
  assert.equal((await answered(code, q.id, presenterKey)).status, 401);
  assert.equal((await fetch(`${BASE}/sessions/${code}/questions/${q.id}`, { method: 'DELETE', headers: withKey(presenterKey) })).status, 401);
  assert.equal((await fetch(`${BASE}/sessions/${code}/close`, { method: 'POST', headers: withKey(presenterKey) })).status, 401);
  assert.equal((await fetch(`${BASE}/sessions/${code}/export.csv`, { headers: withKey(presenterKey) })).status, 401);

  // logged in as somebody else, with the right key: refused (403)
  assert.equal((await answered(code, q.id, presenterKey, other.token)).status, 403);
  assert.equal((await fetch(`${BASE}/sessions/${code}/export.csv`, { headers: withKey(presenterKey, other.token) })).status, 403);

  // the owner's token but a wrong key: refused, and the answer does not reveal who owns the session
  const wrongKey = await answered(code, q.id, 'wrong', owner.token);
  assert.equal(wrongKey.status, 403);
  assert.equal((await wrongKey.json()).error, 'Only the presenter can do this');
  assert.equal((await answered(code, q.id, 'wrong')).status, 403);

  // the owner with the key can do everything
  assert.equal((await answered(code, q.id, presenterKey, owner.token)).status, 200);
  assert.equal((await fetch(`${BASE}/sessions/${code}/export.csv`, { headers: withKey(presenterKey, owner.token) })).status, 200);
  assert.equal((await fetch(`${BASE}/sessions/${code}/close`, { method: 'POST', headers: withKey(presenterKey, owner.token) })).status, 200);

  // after logout the owner is locked out too
  await post('/presenters/logout', null, owner.token);
  assert.equal((await answered(code, q.id, presenterKey, owner.token)).status, 401);
});

test('#15 a session created without login still works with the key only', async () => {
  const { code, presenterKey } = await (await post('/sessions')).json();
  const q = await (await ask(code, 'Anonymous presenter')).json();
  assert.equal((await answered(code, q.id, presenterKey)).status, 200);
  assert.equal((await answered(code, q.id, 'wrong')).status, 403);
});