// Presenter actions - #9 Mark as answered, #10 Delete question, #11 Close session,
// #18 Export questions to CSV (Badr)
// Only the presenter can do these: every request must send the secret presenter key
// (header "X-Presenter-Key") that was returned when the session was created.
const express = require('express');
const db = require('../db');
const { presenterFromRequest } = require('../middleware/auth'); // #15

const router = express.Router();

// Returns the session if the key is right, otherwise answers with 404/403 and returns null
// #15: if the session was created by a logged-in presenter, only that presenter can manage it
function presenterSession(req, res) {
  const code = req.params.code.trim().toUpperCase();
  const session = db
    .prepare('SELECT id, code, presenter_key, presenter_id, closed FROM sessions WHERE code = ?')
    .get(code);

  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return null;
  }
  if (!session.presenter_key || req.get('X-Presenter-Key') !== session.presenter_key) {
    res.status(403).json({ error: 'Only the presenter can do this' });
    return null;
  }
  // #15: an owned session also needs the login of its owner (a session created
  // without login has no owner and, as before, only needs the key)
  if (session.presenter_id !== null) {
    const presenter = presenterFromRequest(req);
    if (!presenter) {
      res.status(401).json({ error: 'Log in as the presenter of this session' });
      return null;
    }
    if (presenter.id !== session.presenter_id) {
      res.status(403).json({ error: 'This session belongs to another presenter' });
      return null;
    }
  }
  return session;
}

// #11: POST /api/sessions/:code/close -> no new questions from now on
router.post('/:code/close', (req, res) => {
  const session = presenterSession(req, res);
  if (!session) return;

  db.prepare('UPDATE sessions SET closed = 1 WHERE id = ?').run(session.id);
  res.json({ code: session.code, closed: true });
});

// #9: PATCH /api/sessions/:code/questions/:id/answered   body: { "answered": true | false }
router.patch('/:code/questions/:id/answered', (req, res) => {
  const session = presenterSession(req, res);
  if (!session) return;

  const answered = req.body?.answered === false ? 0 : 1;
  const result = db
    .prepare('UPDATE questions SET answered = ? WHERE id = ? AND session_id = ?')
    .run(answered, Number(req.params.id), session.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Question not found' });
  }
  res.json({ id: Number(req.params.id), answered: answered === 1 });
});

// #10: DELETE /api/sessions/:code/questions/:id -> remove an inappropriate question
router.delete('/:code/questions/:id', (req, res) => {
  const session = presenterSession(req, res);
  if (!session) return;

  const result = db
    .prepare('DELETE FROM questions WHERE id = ? AND session_id = ?')
    .run(Number(req.params.id), session.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Question not found' });
  }
  res.status(204).end();
});

// #18: GET /api/sessions/:code/export.csv -> all questions of the session as a CSV file
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  // Excel would run a cell that starts with = + - @ as a formula: prefix it with '
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

router.get('/:code/export.csv', (req, res) => {
  const session = presenterSession(req, res);
  if (!session) return;

  const questions = db
    .prepare(
      `SELECT id, text, votes, answered, category, created_at
       FROM questions WHERE session_id = ?
       ORDER BY votes DESC, created_at ASC, id ASC`
    )
    .all(session.id);

  const header = ['id', 'question', 'votes', 'answered', 'category', 'created_at'];
  const rows = questions.map((q) =>
    [q.id, q.text, q.votes, q.answered ? 'yes' : 'no', q.category, q.created_at].map(csvCell).join(',')
  );

  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="questions-${session.code}.csv"`);
  res.send('\uFEFF' + [header.join(','), ...rows].join('\r\n') + '\r\n'); // BOM so Excel reads UTF-8
});

module.exports = router;