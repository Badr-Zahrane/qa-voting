// Story #15 (Presenter login) - Zaighum
// Montato in server.js su /api/presenters
//   POST /register  { username, password } -> 201 { token, username }
//   POST /login     { username, password } -> 200 { token, username }
//   GET  /me                               -> 200 { username }   (needs the token)
//   GET  /me/sessions                      -> 200 [{ code, presenterKey, closed, createdAt }]
//   POST /logout                           -> 204                (needs the token)
// Logging in is optional: anyone can still create a session without an account.
const express = require('express');
const crypto = require('crypto');
const { promisify } = require('util');
const db = require('../db');
const { TOKEN_DAYS, hashToken, requirePresenter } = require('../middleware/auth');

const router = express.Router();
const scrypt = promisify(crypto.scrypt);

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,30}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

// --- passwords: salted scrypt, stored as "salt:hash" in hex ---
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [saltHex, hashHex] = stored.split(':');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// Compared when the username does not exist, so "unknown user" and "wrong password"
// take the same time and give the same answer
const DUMMY_HASH = hashPassword('not-a-real-password');

// --- too many wrong passwords for the same user from the same address: wait ---
const MAX_FAILS = 10;
const WINDOW_MS = 10 * 60 * 1000;
const fails = new Map(); // key -> timestamps of the failed attempts

function failKey(req, username) {
  return `${req.ip}|${username.toLowerCase()}`;
}
function recentFails(key) {
  const recent = (fails.get(key) || []).filter((t) => Date.now() - t < WINDOW_MS);
  if (recent.length) fails.set(key, recent);
  else fails.delete(key);
  return recent.length;
}

function issueToken(presenterId) {
  db.prepare(`DELETE FROM presenter_tokens WHERE created_at <= datetime('now', ?)`).run(`-${TOKEN_DAYS} days`);
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO presenter_tokens (token_hash, presenter_id) VALUES (?, ?)').run(hashToken(token), presenterId);
  return token;
}

function readCredentials(req) {
  const { username, password } = req.body || {};
  return {
    username: typeof username === 'string' ? username.trim() : '',
    password: typeof password === 'string' ? password : '',
  };
}

router.post('/register', async (req, res) => {
  const { username, password } = readCredentials(req);
  if (!USERNAME_RE.test(username)) {
    return res.status(400).json({ error: 'Username: 3-30 characters (letters, numbers, . _ -)' });
  }
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    return res.status(400).json({ error: `Password: ${MIN_PASSWORD}-${MAX_PASSWORD} characters` });
  }

  let id;
  try {
    id = db
      .prepare('INSERT INTO presenters (username, password_hash) VALUES (?, ?)')
      .run(username, await hashPassword(password)).lastInsertRowid;
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'This username is already taken' });
    }
    throw err;
  }
  res.status(201).json({ token: issueToken(id), username });
});

router.post('/login', async (req, res) => {
  const { username, password } = readCredentials(req);
  const key = failKey(req, username);
  if (recentFails(key) >= MAX_FAILS) {
    return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  }

  const presenter = db
    .prepare('SELECT id, username, password_hash FROM presenters WHERE username = ?')
    .get(username);
  const ok = await verifyPassword(password, presenter ? presenter.password_hash : await DUMMY_HASH);

  if (!presenter || !ok) {
    fails.set(key, [...(fails.get(key) || []), Date.now()]);
    return res.status(401).json({ error: 'Wrong username or password' });
  }
  fails.delete(key);
  res.json({ token: issueToken(presenter.id), username: presenter.username });
});

router.get('/me', requirePresenter, (req, res) => {
  res.json({ username: req.presenter.username });
});

// The sessions created while logged in, so the presenter finds them on any device.
// The presenter key is returned only to the owner (valid token).
router.get('/me/sessions', requirePresenter, (req, res) => {
  const rows = db
    .prepare('SELECT code, presenter_key, closed, created_at FROM sessions WHERE presenter_id = ? ORDER BY id DESC')
    .all(req.presenter.id);
  res.json(rows.map((r) => ({ code: r.code, presenterKey: r.presenter_key, closed: Boolean(r.closed), createdAt: r.created_at })));
});

router.post('/logout', requirePresenter, (req, res) => {
  const token = /^Bearer (\S+)$/.exec(req.get('Authorization'))[1];
  db.prepare('DELETE FROM presenter_tokens WHERE token_hash = ?').run(hashToken(token));
  res.status(204).end();
});

module.exports = router;