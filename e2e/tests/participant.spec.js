// Scenario 1 - Participant: join a session with the code, ask a question, upvote it.
const { test, expect } = require('@playwright/test');

test('participant joins with the code, asks a question and upvotes it', async ({ page, request }) => {
  // a presenter has created a session
  const session = await (await request.post('/api/sessions')).json();

  // #2 join with the code on the home page
  await page.goto('/');
  await page.locator('#join-form input').fill(session.code);
  await page.locator('#join-form button').click();
  await expect(page).toHaveURL(new RegExp(`session\\.html\\?code=${session.code}`));

  // #3 ask a question
  await page.fill('#question-input', 'When is the exam?');
  await page.locator('#question-form button[type=submit]').click();
  const item = page.locator('#questions-list li', { hasText: 'When is the exam?' });
  await expect(item).toBeVisible();

  // #5 upvote it, #7 remove the upvote
  await item.locator('.upvote-btn').click();
  await expect(item.locator('.vote-count')).toHaveText('1');
  await item.locator('.upvote-btn').click();
  await expect(item.locator('.vote-count')).toHaveText('0');
});

test('a wrong session code shows an error', async ({ page }) => {
  await page.goto('/');
  await page.locator('#join-form input').fill('ZZZZ');
  await page.locator('#join-form button').click();
  await expect(page.locator('#join-error')).toContainText('Session not found');
});
