// #15 Presenter login (Zaighum)
// The browser sends the login token in the header "Authorization: Bearer <token>".
const crypto = require('crypto');
const db = require('../db');

const TOKEN_DAYS = 7;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Returns { id, username } for a valid, not expired token, otherwise null
function presenterFromRequest(req) {
  const match = /^Bearer (\S+)$/.exec(req.get('Authorization') || '');
  if (!match) return null;
  return (
    db
      .prepare(
        `SELECT p.id, p.username
         FROM presenter_tokens t JOIN presenters p ON p.id = t.presenter_id
         WHERE t.token_hash = ? AND t.created_at > datetime('now', ?)`
      )
      .get(hashToken(match[1]), `-${TOKEN_DAYS} days`) || null
  );
}

function requirePresenter(req, res, next) {
  const presenter = presenterFromRequest(req);
  if (!presenter) {
    return res.status(401).json({ error: 'Presenter login required' });
  }
  req.presenter = presenter;
  next();
}

module.exports = { TOKEN_DAYS, hashToken, presenterFromRequest, requirePresenter };