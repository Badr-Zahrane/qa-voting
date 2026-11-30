// Insights service (bounded context "Insights") - #17 Top questions chart.
// It has no database: the questions belong to the Q&A service, so it asks the
// Q&A service for them via HTTP (service-to-service call, NOT through the gateway).
//   GET /api/insights/:code/top?limit=5 -> [{ id, text, votes }]
//   GET /health                          -> { status }
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3002;
const QA_SERVICE_URL = process.env.QA_SERVICE_URL || 'http://localhost:3001';

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.get('/api/insights/:code/top', async (req, res) => {
  const code = encodeURIComponent(req.params.code.trim().toUpperCase());
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 5, 1), 20);

  let questions;
  try {
    const qaRes = await fetch(`${QA_SERVICE_URL}/api/sessions/${code}/questions`, {
      signal: AbortSignal.timeout(5000),
    });
    if (qaRes.status === 404) {
      return res.status(404).json({ error: 'Session not found' });
    }
    if (!qaRes.ok) throw new Error(`Q&A service answered ${qaRes.status}`);
    questions = await qaRes.json();
  } catch (err) {
    console.error('Q&A service error:', err.message);
    return res.status(502).json({ error: 'Q&A service not available' });
  }

  // Top questions: most votes first, only questions with at least one vote
  const top = questions
    .filter((q) => q.votes > 0)
    .sort((a, b) => b.votes - a.votes)
    .slice(0, limit)
    .map((q) => ({ id: q.id, text: q.text, votes: q.votes }));

  res.json(top);
});

app.listen(PORT, () => {
  console.log(`Insights service running on http://localhost:${PORT}`);
});
