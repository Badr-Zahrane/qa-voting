// Database setup (SQLite). Tables are created automatically on first start.
const path = require('path');
const Database = require('better-sqlite3');

// Each service has its own data: this SQLite file belongs only to the Q&A service.
// In Docker it lives in a volume (DB_PATH=/data/qa.sqlite), so data survives restarts.
const db = new Database(process.env.DB_PATH || path.join(__dirname, 'qa.sqlite'));
db.pragma('foreign_keys = ON');

// Checkpoint 5 (performance): this service does one database operation at a time, so
// every write makes the other requests wait. WAL mode makes each write much shorter
// (it is appended to a log file, fewer disk syncs). Found with the Locust load test.
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    code       TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS questions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id),
    text       TEXT NOT NULL,
    votes      INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS votes (
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    voter_id    TEXT NOT NULL,
    created_at  TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (question_id, voter_id)
  );
`);

// Columns added in Sprint 2 (#9 answered, #11 closed, presenter key).
// ALTER TABLE adds them also to a qa.sqlite created before this change.
function addColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!columns.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
addColumn('sessions', 'presenter_key', 'TEXT');
addColumn('sessions', 'closed', 'INTEGER NOT NULL DEFAULT 0');
addColumn('questions', 'answered', 'INTEGER NOT NULL DEFAULT 0');
addColumn('questions', 'category', 'TEXT');    // #21 topic assigned by the AI
addColumn('questions', 'group_id', 'INTEGER'); // #20 group of similar questions (per session)
addColumn('questions', 'author', 'TEXT');      // #14 optional author name (null = Anonymous)

// Checkpoint 5 (performance): almost every request looks up the questions of ONE
// session. Without an index SQLite reads the whole questions table every time,
// so the app got slower the more questions existed (in all sessions).
db.exec('CREATE INDEX IF NOT EXISTS idx_questions_session ON questions(session_id)');

// #15 Presenter login (Zaighum): optional accounts, login tokens and the owner of a session.
// Passwords are never stored: only a salted scrypt hash. Tokens are stored as SHA-256 hashes.
db.exec(`
  CREATE TABLE IF NOT EXISTS presenters (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS presenter_tokens (
    token_hash   TEXT PRIMARY KEY,
    presenter_id INTEGER NOT NULL REFERENCES presenters(id),
    created_at   TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);
addColumn('sessions', 'presenter_id', 'INTEGER'); // who created the session (null = nobody was logged in)

module.exports = db;