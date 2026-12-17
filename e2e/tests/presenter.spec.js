// Scenario 2 - Presenter: create a session, see the participants' questions,
// mark one as answered and close the session.
const { test, expect } = require('@playwright/test');

test('presenter creates a session, marks a question as answered and closes it', async ({ page, request }) => {
  // #1 create the session on the home page and open the presenter view
  await page.goto('/');
  await page.locator('#create-btn').click();
  const link = page.locator('#open-session-link');
  await expect(link).toBeVisible();
  const code = new URL(await link.getAttribute('href'), 'http://x').searchParams.get('code');
  await link.click();
  await expect(page.locator('#session-code')).toHaveText(code);

  // a participant asks two questions
  await request.post(`/api/sessions/${code}/questions`, { data: { text: 'First question' } });
  await request.post(`/api/sessions/${code}/questions`, { data: { text: 'Second question' } });
  await page.reload();

  // #9 mark the first one as answered: it moves to the bottom with a badge
  const first = page.locator('#questions-list li', { hasText: 'First question' });
  await first.locator('.answer-btn').click();
  await expect(first.locator('.answered-badge')).toBeVisible();
  await expect(page.locator('#questions-list li').last()).toContainText('First question');

  // #11 close the session: participants can no longer ask
  page.once('dialog', (d) => d.accept());
  await page.locator('#close-btn').click();
  await expect(page.locator('#session-status')).toContainText('closed');
  const late = await request.post(`/api/sessions/${code}/questions`, { data: { text: 'Too late' } });
  expect(late.status()).toBe(403);
});
