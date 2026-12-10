// Questions logic - #3 Submit question, #4 See all questions (Zaighum)
// #5 Upvote and #6 Sort by votes (Stefano)
// #7 Remove upvote and #8 One vote per user
// #14 Anonymous questions
// The current session code is in SESSION_CODE (from session.js).

const questionsList = document.getElementById('questions-list');
const questionForm = document.getElementById('question-form');
const questionInput = document.getElementById('question-input');
const authorInput = document.getElementById('author-input');
const anonymousCheckbox = document.getElementById('anonymous-checkbox');

// Funzione di supporto per evitare attacchi XSS
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// #14 Gestione UX campo nome / anonimo
if (authorInput && anonymousCheckbox) {
  const savedName = localStorage.getItem('qa_participant_name') || '';
  if (savedName) {
    authorInput.value = savedName;
  }

  // Se l'utente scrive un nome, deseleziona automaticamente "Ask anonymously"
  authorInput.addEventListener('input', () => {
    if (authorInput.value.trim().length > 0) {
      anonymousCheckbox.checked = false;
    } else {
      anonymousCheckbox.checked = true;
    }
  });

  // Se l'utente seleziona "Ask anonymously", disabilita visivamente il campo nome
  anonymousCheckbox.addEventListener('change', () => {
    authorInput.disabled = anonymousCheckbox.checked;
    if (!anonymousCheckbox.checked) {
      authorInput.focus();
    }
  });

  // Stato iniziale
  authorInput.disabled = anonymousCheckbox.checked;
}

// Genera o recupera l'ID univoco del partecipante (#8 One vote per user)
function getVoterId() {
  let id = localStorage.getItem('qa_voter_id');
  if (!id) {
    id = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'voter-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    localStorage.setItem('qa_voter_id', id);
  }
  return id;
}

// Gestisce la memoria locale degli ID votati per aggiornare lo stato grafico del pulsante
function getVotedSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem('qa_voted_questions') || '[]'));
  } catch {
    return new Set();
  }
}

function saveVotedSet(set) {
  localStorage.setItem('qa_voted_questions', JSON.stringify([...set]));
}

// -------------------------------------------------------------
// Story #5, #7 & #8: Toggle Upvote / Remove Upvote
// -------------------------------------------------------------
async function handleToggleVote(questionId, voteCountEl, buttonEl) {
  const voterId = getVoterId();
  const votedSet = getVotedSet();
  const alreadyVoted = votedSet.has(questionId);

  try {
    buttonEl.disabled = true;

    const res = await fetch(`/api/questions/${questionId}/upvote`, {
      method: alreadyVoted ? 'DELETE' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Voter-Id': voterId
      }
    });

    if (!res.ok) {
      if (res.status === 409) {
        votedSet.add(questionId);
        saveVotedSet(votedSet);
        await loadQuestions();
        return;
      }
      throw new Error('Failed to update vote');
    }

    const data = await res.json();

    if (alreadyVoted) {
      votedSet.delete(questionId);
    } else {
      votedSet.add(questionId);
    }
    saveVotedSet(votedSet);

    voteCountEl.textContent = data.votes;
    await loadQuestions();
  } catch (err) {
    console.error('Error toggling vote:', err);
    alert('Errore durante l\'aggiornamento del voto. Riprova.');
  } finally {
    buttonEl.disabled = false;
  }
}

// -------------------------------------------------------------
// Story #4, #6 & #14: Rendering della lista ordinata
// -------------------------------------------------------------
async function loadQuestions() {
  if (!SESSION_CODE) return;

  try {
    const res = await fetch(`/api/sessions/${encodeURIComponent(SESSION_CODE)}/questions`);
    if (!res.ok) {
      throw new Error('Failed to fetch questions');
    }

    const questions = await res.json();
    questionsList.innerHTML = '';

    if (questions.length === 0) {
      questionsList.innerHTML = '<li class="no-questions">Nessuna domanda presente. Fanne una tu!</li>';
      return;
    }

    const votedSet = getVotedSet();

    questions.forEach((q) => {
      const isVoted = votedSet.has(q.id);
      const li = document.createElement('li');
      li.className = q.answered ? 'question-item answered' : 'question-item';
      const authorLabel = q.author ? escapeHtml(q.author) : 'Anonymous';

      li.innerHTML = `
        <div class="question-body">
          <p class="question-text">${escapeHtml(q.text)}${q.answered ? ' <span class="answered-badge">✓ Answered</span>' : ''}</p>
          <div class="question-meta">
            <small class="question-author"><strong>${authorLabel}</strong></small>
            <small class="question-date"> · ${new Date(q.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
            ${q.category ? `<span class="question-tag">${escapeHtml(q.category)}</span>` : ''}
            ${q.group_id ? `<span class="question-tag question-group">Group ${q.group_id}</span>` : ''}
          </div>
        </div>
        <div class="question-actions">
          <button class="upvote-btn ${isVoted ? 'voted' : ''}" data-id="${q.id}" title="${isVoted ? 'Remove upvote' : 'Upvote'}">
            ▲ <span class="vote-count">${q.votes}</span>
          </button>
        </div>
      `;

      const upvoteBtn = li.querySelector('.upvote-btn');
      const voteCountSpan = li.querySelector('.vote-count');

      upvoteBtn.addEventListener('click', () => {
        handleToggleVote(q.id, voteCountSpan, upvoteBtn);
      });

      questionsList.appendChild(li);
    });
  } catch (err) {
    console.error('Error loading questions:', err);
  }
}

// -------------------------------------------------------------
// Story #3 & #14: Inserimento nuova domanda (anonima o con nome)
// -------------------------------------------------------------
if (questionForm) {
  questionForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = questionInput.value.trim();
    if (!text) return;

    const anonymous = anonymousCheckbox ? anonymousCheckbox.checked : true;
    const author = !anonymous && authorInput ? authorInput.value.trim() : '';

    if (!anonymous && author) {
      localStorage.setItem('qa_participant_name', author);
    }

    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(SESSION_CODE)}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, author, anonymous })
      });

      if (res.ok) {
        questionInput.value = '';
        await loadQuestions();
      }
    } catch (err) {
      console.error('Error creating question:', err);
    }
  });
}

// Caricamento iniziale all'avvio della pagina
// #12 Live updates (Badr): the list reloads every 5 seconds, so new questions,
// votes and answered questions appear without refreshing the page
if (SESSION_CODE) {
  loadQuestions();
  setInterval(loadQuestions, 5000);
}