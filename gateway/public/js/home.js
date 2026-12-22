// Home page logic - #1 Create session, #2 Join session with code (Badr)
// #16 Session history

const HISTORY_STORAGE_KEY = 'qa_presenter_sessions';

function getStoredSessions() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredSession(code, presenterKey) {
  const sessions = getStoredSessions().filter((s) => s.code !== code);
  sessions.unshift({ code, presenterKey });
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(sessions));
}

function removeStoredSession(code) {
  const sessions = getStoredSessions().filter((s) => s.code !== code);
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(sessions));
}

// #16 Load and render presenter's past sessions
async function loadSessionHistory() {
  const stored = getStoredSessions();
  const historySection = document.getElementById('history-section');
  const historyList = document.getElementById('session-history-list');

  if (!historySection || !historyList) return;
  if (stored.length === 0) {
    historySection.hidden = true;
    return;
  }

  try {
    const res = await fetch('/api/sessions/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessions: stored }),
    });
    if (!res.ok) return;

    const validSessions = await res.json();

    // Pulisce dal localStorage eventuali sessioni non più esistenti nel DB
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(validSessions.map((s) => ({ code: s.code, presenterKey: s.presenterKey })))
    );

    if (validSessions.length === 0) {
      historySection.hidden = true;
      return;
    }

    historyList.innerHTML = '';
    validSessions.forEach((s) => {
      const li = document.createElement('li');
      li.className = 'history-item';
      li.style.display = 'flex';
      li.style.justifyContent = 'space-between';
      li.style.alignItems = 'center';
      li.style.padding = '0.5rem 0';
      li.style.borderBottom = '1px solid #e5e7eb';

      const dateStr = s.createdAt
        ? new Date(s.createdAt + 'Z').toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' })
        : '';
      const statusLabel = s.closed ? 'Closed' : 'Open';
      const questionsLabel = s.questionCount === 1 ? '1 question' : `${s.questionCount} questions`;

      li.innerHTML = `
        <div>
          <strong>${s.code}</strong>
          <small style="margin-left: 0.5rem; color: #6b7280;">${dateStr} · ${questionsLabel} · ${statusLabel}</small>
        </div>
        <div style="display: flex; gap: 0.5rem; align-items: center;">
          <a href="presenter.html?code=${encodeURIComponent(s.code)}&key=${encodeURIComponent(s.presenterKey)}">Open &rarr;</a>
          <button type="button" class="secondary remove-history-btn" title="Remove from history" style="padding: 0.2rem 0.5rem;">&times;</button>
        </div>
      `;

      li.querySelector('.remove-history-btn').addEventListener('click', () => {
        removeStoredSession(s.code);
        loadSessionHistory();
      });

      historyList.appendChild(li);
    });

    historySection.hidden = false;
  } catch (err) {
    console.error('Error loading session history:', err);
  }
}

// #1 Create session: ask the server for a new session and show its code
document.getElementById('create-btn').addEventListener('click', async () => {
  const res = await fetch('/api/sessions', { method: 'POST', headers: authHeaders() }); // #15: with the token if logged in
  const session = await res.json();

  document.getElementById('new-code').textContent = session.code;
  document.getElementById('open-session-link').href =
    `presenter.html?code=${session.code}&key=${session.presenterKey}`;
  document.getElementById('create-result').hidden = false;

  // #16 Save to presenter's session history and refresh list
  saveStoredSession(session.code, session.presenterKey);
  loadSessionHistory();
});

// #2 Join session: check that the code exists, then open the session page
document.getElementById('join-form').addEventListener('submit', async (event) => {
  event.preventDefault(); // don't reload the page
  const code = document.getElementById('join-code').value.trim().toUpperCase();
  const errorEl = document.getElementById('join-error');

  const res = await fetch(`/api/sessions/${encodeURIComponent(code)}`);
  if (res.ok) {
    window.location.href = `session.html?code=${code}`;
  } else {
    errorEl.textContent = 'Session not found. Check the code.';
  }
});

// Carica lo storico all'avvio della home page
loadSessionHistory();