// Q&A Session service (bounded context "Q&A Session"): sessions, questions, votes,
// presenter actions. It owns the Q&A data (its own SQLite file).
// The browser never calls it directly: requests arrive through the API gateway.
const express = require('express');

const sessionsRouter = require('./routes/sessions');
const questionsRouter = require('./routes/questions');
const votesRouter = require('./routes/votes');
const aiRouter = require('./routes/ai');
const presenterRouter = require('./routes/presenter');
const presentersRouter = require('./routes/presenters');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());

// API routes - one file per area, so we don't edit the same file
app.use('/api/sessions', sessionsRouter);   // #1, #2  (Badr)
app.use('/api/sessions', questionsRouter);  // #3, #4  (Zaighum)
app.use('/api/questions', votesRouter);     // #5, #6  (Stefano)
app.use('/api/sessions', aiRouter);         // #20, #21 (Zaighum) - calls the ai-service via HTTP
app.use('/api/sessions', presenterRouter);  // #9, #10, #11 (Badr)
app.use('/api/presenters', presentersRouter); // #15 (Zaighum) - optional presenter login

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.listen(PORT, () => {
  console.log(`Q&A service running on http://localhost:${PORT}`);
});
