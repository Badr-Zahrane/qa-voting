// Stories #5 (Upvote), #6 (Sort), #7 (Remove upvote), #8 (One vote per user)
const express = require('express');
const db = require('../db');

const router = express.Router();

// Helper per estrarre e validare voter_id (inviato nell'header X-Voter-Id o nel body)
function getVoterId(req) {
  const voterId = req.headers['x-voter-id'] || req.body?.voterId;
  return typeof voterId === 'string' && voterId.trim().length > 0 ? voterId.trim() : null;
}

// Story #5 & #8: POST /api/questions/:id/upvote -> aggiunge voto se l'utente non ha già votato
router.post('/:id/upvote', (req, res) => {
  const questionId = parseInt(req.params.id, 10);
  if (isNaN(questionId)) {
    return res.status(400).json({ error: 'Invalid question ID' });
  }

  const voterId = getVoterId(req);
  if (!voterId) {
    return res.status(400).json({ error: 'Voter ID is required' });
  }

  // Controlla che la domanda esista
  const question = db.prepare('SELECT id, votes FROM questions WHERE id = ?').get(questionId);
  if (!question) {
    return res.status(404).json({ error: 'Question not found' });
  }

  // #8: Verifica se questo utente ha già votato questa domanda
  const existingVote = db
    .prepare('SELECT 1 FROM votes WHERE question_id = ? AND voter_id = ?')
    .get(questionId, voterId);

  if (existingVote) {
    return res.status(409).json({ error: 'User has already upvoted this question', votes: question.votes });
  }

  // Transazione atomica: registra il voto e incrementa il contatore
  const addVote = db.transaction(() => {
    db.prepare('INSERT INTO votes (question_id, voter_id) VALUES (?, ?)').run(questionId, voterId);
    db.prepare('UPDATE questions SET votes = votes + 1 WHERE id = ?').run(questionId);
  });
  addVote();

  const updated = db.prepare('SELECT id, votes FROM questions WHERE id = ?').get(questionId);
  res.json({ id: updated.id, votes: updated.votes, voted: true });
});

// Story #7: DELETE /api/questions/:id/upvote -> rimuove il voto dell'utente
router.delete('/:id/upvote', (req, res) => {
  const questionId = parseInt(req.params.id, 10);
  if (isNaN(questionId)) {
    return res.status(400).json({ error: 'Invalid question ID' });
  }

  const voterId = getVoterId(req);
  if (!voterId) {
    return res.status(400).json({ error: 'Voter ID is required' });
  }

  const question = db.prepare('SELECT id, votes FROM questions WHERE id = ?').get(questionId);
  if (!question) {
    return res.status(404).json({ error: 'Question not found' });
  }

  // Transazione atomica: rimuove il voto e decrementa il contatore insieme
  const removeVote = db.transaction(() => {
    const deleteResult = db
      .prepare('DELETE FROM votes WHERE question_id = ? AND voter_id = ?')
      .run(questionId, voterId);

    if (deleteResult.changes === 0) {
      return false;
    }

    db.prepare('UPDATE questions SET votes = MAX(0, votes - 1) WHERE id = ?').run(questionId);
    return true;
  });

  if (!removeVote()) {
    return res.status(404).json({ error: 'Vote not found for this user', votes: question.votes });
  }

  const updated = db.prepare('SELECT id, votes FROM questions WHERE id = ?').get(questionId);
  res.json({ id: updated.id, votes: updated.votes, voted: false });
});

module.exports = router;
