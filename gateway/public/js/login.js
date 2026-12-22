// #15 Presenter login (Zaighum) - login and registration form.
// Needs auth.js. On success the token is saved and the presenter goes back to the home page.
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const registerBtn = document.getElementById('register-btn');

async function sendCredentials(action) {
  loginError.textContent = '';
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;

  try {
    const res = await fetch(`/api/presenters/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Something went wrong. Try again.');
    }
    saveLogin(data.token, data.username);
    window.location.href = '/';
  } catch (err) {
    loginError.textContent = err.message;
  }
}

loginForm.addEventListener('submit', (event) => {
  event.preventDefault(); // don't reload the page
  sendCredentials('login');
});

registerBtn.addEventListener('click', () => {
  if (loginForm.reportValidity()) sendCredentials('register');
});