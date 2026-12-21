// Presenter page - #9 Mark as answered, #10 Delete question, #11 Close session (Badr)
// #17 Top questions chart
// URL: presenter.html?code=AB12&key=<presenter key>
const params = new URLSearchParams(window.location.search);
const CODE = (params.get('code') || '').toUpperCase();
const KEY = params.get('key') || '';

const listEl = document.getElementById('questions-list');
const errorEl = document.getElementById('presenter-error');
const statusEl = document.getElementById('session-status');
const closeBtn = document.getElementById('close-btn');
const chartSection = document.getElementById('chart-section');
const chartCanvas = document.getElementById('top-questions-chart');
let topQuestionsChart = null;

document.getElementById('session-code').textContent = CODE;
const participantUrl = `${window.location.origin}/session.html?code=${CODE}`;
const participantLink = document.getElementById('participant-link');
participantLink.href = participantUrl;
participantLink.textContent = participantUrl;

// Every presenter request sends the secret key (and the login token, if logged in: #15)
function presenterFetch(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'X-Presenter-Key': KEY, ...authHeaders() },
  });
}

// #15: a session of a logged-in presenter can be managed only by that presenter
function showAccessError(res) {
  if (res.status === 401) {
    errorEl.innerHTML = 'This session belongs to a presenter account. <a href="login.html">Log in</a> to manage it.';
  } else {
    errorEl.textContent = 'Only the presenter can do this (wrong link or wrong account).';
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function showClosed() {
  statusEl.textContent = 'This session is closed: participants can no longer ask questions.';
  closeBtn.hidden = true;
}

// #17 Top questions chart: the top 5 questions (at least 1 vote) come from the
// Insights service (GET /api/insights/:code/top, through the gateway)
async function loadTopQuestions() {
  try {
    const res = await fetch(`/api/insights/${encodeURIComponent(CODE)}/top?limit=5`);
    if (!res.ok) return;
    renderTopQuestionsChart(await res.json());
  } catch (err) {
    console.error('Insights not available:', err);
  }
}

function renderTopQuestionsChart(top) {
  if (!chartCanvas || !window.Chart) return;

  if (top.length === 0) {
    chartSection.hidden = true;
    return;
  }

  chartSection.hidden = false;

  const labels = top.map((q) => (q.text.length > 40 ? q.text.slice(0, 40) + '…' : q.text));
  const data = top.map((q) => q.votes);

  if (topQuestionsChart) {
    topQuestionsChart.data.labels = labels;
    topQuestionsChart.data.datasets[0].data = data;
    topQuestionsChart.update();
    return;
  }

  topQuestionsChart = new Chart(chartCanvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Upvotes',
          data,
          backgroundColor: 'rgba(37, 99, 235, 0.75)',
          borderColor: 'rgb(37, 99, 235)',
          borderWidth: 1,
          borderRadius: 4,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          beginAtZero: true,
          ticks: { stepSize: 1, precision: 0 },
        },
      },
      plugins: {
        legend: { display: false },
      },
    },
  });
}

async function loadSession() {
  const res = await fetch(`/api/sessions/${encodeURIComponent(CODE)}`);
  if (!res.ok) {
    errorEl.textContent = 'This session does not exist.';
    return;
  }
  const session = await res.json();
  if (session.closed) showClosed();
}

async function loadQuestions() {
  const res = await fetch(`/api/sessions/${encodeURIComponent(CODE)}/questions`);
  if (!res.ok) return;
  const questions = await res.json();

  loadTopQuestions();

  listEl.innerHTML = '';
  if (questions.length === 0) {
    listEl.innerHTML = '<li class="no-questions">No questions yet.</li>';
    return;
  }

  questions.forEach((q) => {
    const li = document.createElement('li');
    li.className = q.answered ? 'question-item answered' : 'question-item';
    li.innerHTML = `
      <span class="votes-badge">▲ ${q.votes}</span>
      <div class="question-body">
        <p class="question-text">${escapeHtml(q.text)}${q.answered ? ' <span class="answered-badge">✓ Answered</span>' : ''}</p>
      </div>
      <div class="presenter-actions">
        <button class="secondary answer-btn">${q.answered ? 'Undo' : '✓ Answered'}</button>
        <button class="danger delete-btn" title="Delete question">🗑</button>
      </div>`;

    // #9 Mark as answered (or undo)
    li.querySelector('.answer-btn').addEventListener('click', async () => {
      const res = await presenterFetch(
        `/api/sessions/${encodeURIComponent(CODE)}/questions/${q.id}/answered`,
        { method: 'PATCH', body: JSON.stringify({ answered: !q.answered }) }
      );
      if (res.status === 401 || res.status === 403) showAccessError(res);
      loadQuestions();
    });

    // #10 Delete question
    li.querySelector('.delete-btn').addEventListener('click', async () => {
      if (!window.confirm('Delete this question?')) return;
      const res = await presenterFetch(
        `/api/sessions/${encodeURIComponent(CODE)}/questions/${q.id}`,
        { method: 'DELETE' }
      );
      if (res.status === 401 || res.status === 403) showAccessError(res);
      loadQuestions();
    });

    listEl.appendChild(li);
  });
}

// #11 Close session
closeBtn.addEventListener('click', async () => {
  if (!window.confirm('Close the session? Participants will not be able to ask new questions.')) return;
  const res = await presenterFetch(`/api/sessions/${encodeURIComponent(CODE)}/close`, { method: 'POST' });
  if (res.ok) {
    showClosed();
  } else if (res.status === 401 || res.status === 403) {
    showAccessError(res);
  }
});

// #18 Export questions to CSV: the request needs the presenter key in a header,
// so the file is downloaded with fetch and saved through a temporary link
document.getElementById('export-btn').addEventListener('click', async () => {
  const res = await presenterFetch(`/api/sessions/${encodeURIComponent(CODE)}/export.csv`);
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) showAccessError(res);
    else errorEl.textContent = 'Export failed, please try again.';
    return;
  }
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = `questions-${CODE}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});

loadSession();
loadQuestions();
setInterval(loadQuestions, 5000); // refresh every 5 seconds to see new questions and votes
