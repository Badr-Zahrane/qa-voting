// Session page logic - loads the session from the code in the URL (Badr)
// Other scripts can use SESSION_CODE.
const SESSION_CODE = (new URLSearchParams(window.location.search).get('code') || '').toUpperCase();
document.getElementById('session-code').textContent = SESSION_CODE;

// #2: if the code doesn't exist, show an error
// #11: in a closed session participants can no longer ask questions
// #12 Live updates: the state is checked again every 5 seconds, so the form
// disappears as soon as the presenter closes the session
async function checkSession() {
  const res = await fetch(`/api/sessions/${encodeURIComponent(SESSION_CODE)}`);
  if (!res.ok) {
    document.getElementById('session-error').textContent = 'This session does not exist.';
    return false;
  }
  const session = await res.json();
  if (session.closed) {
    document.getElementById('session-error').textContent = 'This session is closed.';
    const form = document.getElementById('question-form-section');
    if (form) form.hidden = true;
    return false;
  }
  return true;
}

checkSession().then((open) => {
  if (!open) return;
  const timer = setInterval(async () => {
    if (!(await checkSession().catch(() => true))) clearInterval(timer);
  }, 5000);
});
