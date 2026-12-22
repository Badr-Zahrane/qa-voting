// Stories #1 (Create session), #2 (Join session with code) - Badr
// Story #16 (Session history)
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { presenterFromRequest } = require('../middleware/auth'); // #15

const router = express.Router();

// Random 4-character code, e.g. "AB12" (no 0/O and 1/I to avoid confusion)
function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// #1: POST /api/sessions -> create a session, return { id, code, presenterKey }
// The presenterKey is a secret only the creator gets: it opens the presenter page (#9-#11).
router.post('/', (req, res) => {
  let code;
  do {
    code = generateCode();
  } while (db.prepare('SELECT id FROM sessions WHERE code = ?').get(code)); // codes must be unique

  const presenterKey = crypto.randomBytes(12).toString('hex');
  const presenter = presenterFromRequest(req); // #15: null if nobody is logged in (it still works)
  const result = db
    .prepare('INSERT INTO sessions (code, presenter_key, presenter_id) VALUES (?, ?, ?)')
    .run(code, presenterKey, presenter ? presenter.id : null);
  res.status(201).json({ id: result.lastInsertRowid, code, presenterKey });
});

// #16: POST /api/sessions/history -> validate presenter sessions and return their details + question count
// Body: { "sessions": [{ "code": "AB12", "presenterKey": "..." }] }
router.post('/history', (req, res) => {
  const items = Array.isArray(req.body?.sessions) ? req.body.sessions : [];
  if (items.length === 0) {
    return res.json([]);
  }

  const stmt = db.prepare(`
    SELECT s.id, s.code, s.closed, s.created_at, COUNT(q.id) AS question_count
    FROM sessions s
    LEFT JOIN questions q ON q.session_id = s.id
    WHERE s.code = ? AND s.presenter_key = ?
    GROUP BY s.id
  `);

  const validSessions = [];
  const seen = new Set();

  for (const item of items) {
    const code = typeof item?.code === 'string' ? item.code.trim().toUpperCase() : '';
    const key = typeof item?.presenterKey === 'string' ? item.presenterKey.trim() : '';
    if (!code || !key || seen.has(code)) continue;
    seen.add(code);

    const row = stmt.get(code, key);
    if (row) {
      validSessions.push({
        code: row.code,
        presenterKey: key,
        closed: Boolean(row.closed),
        createdAt: row.created_at,
        questionCount: row.question_count,
      });
    }
  }

  // Ordina dalla più recente alla più vecchia
  validSessions.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  res.json(validSessions);
});

// #2: GET /api/sessions/:code -> return the session, or 404 if the code doesn't exist
router.get('/:code', (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const session = db.prepare('SELECT id, code, closed, created_at FROM sessions WHERE code = ?').get(code);

  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  res.json(session);
});

module.exports = router;