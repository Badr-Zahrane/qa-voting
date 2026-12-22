// Automated API tests for the Q&A service (node:test, no extra dependencies).
// Each run starts the service on its own port with a fresh, temporary database.
// Run: npm test   (inside qa-service/)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3901;
const BASE = `http://localhost:${PORT}/api`;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-test-'));
let server;

before(async () => {
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(tmpDir, 'test.sqlite'),
           AI_SERVICE_URL: 'http://localhost:1' }, // no AI service in these tests
    stdio: 'ignore',
  });
  // wait until the service answers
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

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const createSession = async () => (await fetch(`${BASE}/sessions`, { method: 'POST' })).json();
const ask = (code, text, extra = {}) => fetch(`${BASE}/sessions/${code}/questions`, json({ text, ...extra }));
const questions = async (code) => (await fetch(`${BASE}/sessions/${code}/questions`)).json();
const upvote = (id, voter, method = 'POST') =>
  fetch(`${BASE}/questions/${id}/upvote`, { method, headers: { 'X-Voter-Id': voter } });

test('#1 #2 create a session and join it with its code', async () => {
  const s = await createSession();
  assert.match(s.code, /^[A-Z0-9]{4}$/);
  assert.ok(s.presenterKey);

  const joined = await fetch(`${BASE}/sessions/${s.code.toLowerCase()}`); // code is case-insensitive
  assert.equal(joined.status, 200);
  assert.equal((await joined.json()).code, s.code);

  assert.equal((await fetch(`${BASE}/sessions/ZZZZ`)).status, 404);
});

test('#3 #4 submit questions and see them; empty or too long text is refused', async () => {
  const { code } = await createSession();
  assert.equal((await ask(code, 'When is the exam?')).status, 201);
  assert.equal((await ask(code, '   ')).status, 400);
  assert.equal((await ask(code, 'x'.repeat(501))).status, 400);

  const list = await questions(code);
  assert.equal(list.length, 1);
  assert.equal(list[0].text, 'When is the exam?');
});

test('#5 #6 #7 #8 upvote, one vote per user, remove upvote, sorted by votes', async () => {
  const { code } = await createSession();
  const a = await (await ask(code, 'Question A')).json();
  const b = await (await ask(code, 'Question B')).json();

  assert.equal((await upvote(b.id, 'alice')).status, 200);
  assert.equal((await upvote(b.id, 'alice')).status, 409); // #8 same user cannot vote twice
  assert.equal((await upvote(b.id, 'bob')).status, 200);
  assert.equal((await upvote(a.id, 'alice')).status, 200);

  let list = await questions(code);
  assert.deepEqual(list.map((q) => [q.text, q.votes]), [['Question B', 2], ['Question A', 1]]); // #6

  assert.equal((await upvote(b.id, 'bob', 'DELETE')).status, 200); // #7
  list = await questions(code);
  assert.equal(list.find((q) => q.id === b.id).votes, 1);
});

test('#9 #10 #11 presenter actions need the presenter key', async () => {
  const { code, presenterKey } = await createSession();
  const q1 = await (await ask(code, 'First')).json();
  const q2 = await (await ask(code, 'Second')).json();
  const key = (k) => ({ 'Content-Type': 'application/json', 'X-Presenter-Key': k });

  // wrong key -> 403
  const wrong = await fetch(`${BASE}/sessions/${code}/questions/${q1.id}/answered`,
    { method: 'PATCH', headers: key('wrong'), body: JSON.stringify({ answered: true }) });
  assert.equal(wrong.status, 403);

  // #9 answered questions go to the bottom
  const ok = await fetch(`${BASE}/sessions/${code}/questions/${q1.id}/answered`,
    { method: 'PATCH', headers: key(presenterKey), body: JSON.stringify({ answered: true }) });
  assert.equal(ok.status, 200);
  let list = await questions(code);
  assert.equal(list.at(-1).id, q1.id);
  assert.equal(list.at(-1).answered, 1);

  // #10 delete
  const del = await fetch(`${BASE}/sessions/${code}/questions/${q2.id}`, { method: 'DELETE', headers: key(presenterKey) });
  assert.equal(del.status, 204);
  list = await questions(code);
  assert.equal(list.length, 1);

  // #11 close: no new questions afterwards
  assert.equal((await fetch(`${BASE}/sessions/${code}/close`, { method: 'POST', headers: key('wrong') })).status, 403);
  assert.equal((await fetch(`${BASE}/sessions/${code}/close`, { method: 'POST', headers: key(presenterKey) })).status, 200);
  assert.equal((await ask(code, 'Too late')).status, 403);
});

test('#14 anonymous by default, optional name', async () => {
  const { code } = await createSession();
  await ask(code, 'Anonymous one', { anonymous: true, author: 'Hidden' });
  await ask(code, 'Named one', { anonymous: false, author: 'Badr' });
  const list = await questions(code);
  assert.equal(list.find((q) => q.text === 'Anonymous one').author, null);
  assert.equal(list.find((q) => q.text === 'Named one').author, 'Badr');
});

test('#16 session history only returns sessions with the right key', async () => {
  const s = await createSession();
  const res = await fetch(`${BASE}/sessions/history`, json({ sessions: [
    { code: s.code, presenterKey: s.presenterKey },
    { code: s.code, presenterKey: 'wrong' },
  ] }));
  const history = await res.json();
  assert.equal(history.length, 1);
  assert.equal(history[0].code, s.code);
});

test('#18 export CSV is presenter-only and escapes quotes', async () => {
  const { code, presenterKey } = await createSession();
  await ask(code, 'Is "Docker" on the exam?');
  assert.equal((await fetch(`${BASE}/sessions/${code}/export.csv`)).status, 403);

  const res = await fetch(`${BASE}/sessions/${code}/export.csv`, { headers: { 'X-Presenter-Key': presenterKey } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  const csv = await res.text();
  assert.match(csv, /id,question,votes,answered,category,created_at/);
  assert.match(csv, /"Is ""Docker"" on the exam\?"/);
});

test('#20 #21 AI analysis answers 502 when the AI service is down', async () => {
  const { code } = await createSession();
  await ask(code, 'Something');
  const res = await fetch(`${BASE}/sessions/${code}/analyze`, { method: 'POST' });
  assert.equal(res.status, 502);
});
