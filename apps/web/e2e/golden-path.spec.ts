import { expect, test } from '@playwright/test';

/**
 * Founder golden path in fixture mode: sign up, create a company and a mission whose
 * payments need approval, approve them, and see the report, labeled states and receipt rules.
 */
test('mission → approvals → report → replayable event log', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@agentverse.test`;

  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('e2e-password-123456');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/missions$/);

  await page.getByLabel('Company name').fill('E2E Labs');
  await page.getByRole('button', { name: 'Create company' }).click();

  await page.getByLabel('Objective').fill('Map the competitor landscape for AI meeting-notes tools for small agencies.');
  await page.getByLabel('Budget cap').fill('0.5');
  // Below the fixture price, so every paid call waits for the founder.
  await page.getByLabel('Auto-approve up to').fill('0.05');
  await page.getByRole('button', { name: 'Create mission' }).click();
  await page.getByRole('link', { name: /Map the competitor landscape/ }).first().click();
  await expect(page).toHaveURL(/\/missions\/[0-9a-f-]{36}$/);

  // Realtime delivers insert hints (RLS-filtered); the poll is only a fallback.
  await expect(page.getByTestId('realtime')).toHaveText('Realtime connected', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Start mission' }).click();

  // Research and audio are each paid once; both need approval.
  for (let round = 0; round < 2; round += 1) {
    const approve = page.getByRole('button', { name: 'Approve payment' });
    await expect(approve).toBeVisible({ timeout: 45_000 });
    await approve.click();
    await expect(approve).toBeHidden({ timeout: 15_000 });
  }

  const feed = page.getByTestId('event-feed');
  await expect(feed.getByText('Mission completed')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.page-head [data-state="done"]')).toHaveText('completed');

  // Fixture payments are simulated: labeled, no receipt and no explorer link.
  await expect(page.locator('.payment [data-state="simulated"]')).toHaveCount(2);
  await expect(page.getByText('Fixture payment: no transaction exists.')).toHaveCount(2);
  await expect(page.getByRole('link', { name: /Solana Explorer/ })).toHaveCount(0);

  // Report and audio are labeled as fixture content.
  await expect(page.getByText('Deterministic fixture text — not real research.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sources' })).toBeVisible();
  await expect(page.getByText(/No audio was generated/)).toBeVisible();

  // Events are in sequence order with no gaps; a reload replays the same log.
  const sequences = await feed.locator('.activity-event__seq').allTextContents();
  const numbers = sequences.map((text) => Number(/#(\d+)/.exec(text)![1]));
  expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  await page.reload();
  await expect(feed.locator('.activity-event')).toHaveCount(numbers.length, { timeout: 15_000 });

  // City: live state from the same reducer, then a read-only replay that reaches the same end.
  await page.getByRole('link', { name: 'Open city' }).click();
  await expect(page).toHaveURL(/\/city$/);
  const buildings = page.getByRole('list', { name: 'Buildings' });
  for (const plot of ['atlas', 'scout', 'echo', 'treasury']) {
    await expect(buildings.locator(`[data-plot="${plot}"]`)).toHaveAttribute('data-state', 'done', { timeout: 15_000 });
  }
  await expect(page.locator('.city-canvas')).toHaveAttribute('data-webgl', /true|false/);
  await page.getByRole('button', { name: 'Treasury' }).click();
  await page.screenshot({ path: 'test-results/city-live.png', fullPage: true });
  await expect(page.getByTestId('selection').locator('[data-state="simulated"]')).toHaveCount(2);

  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect(page.locator('[data-state="replay"]')).toBeVisible();
  const position = page.getByTestId('replay-position');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(position).toHaveText(`0 / ${numbers.length}`);
  await expect(buildings.locator('[data-plot="atlas"]')).toHaveAttribute('data-state', 'idle');
  // Scrub with the keyboard to the end, then back to the start.
  await page.getByLabel('Replay position').press('End');
  await expect(position).toHaveText(`${numbers.length} / ${numbers.length}`);
  await expect(buildings.locator('[data-plot="atlas"]')).toHaveAttribute('data-state', 'done');
  await page.getByLabel('Replay position').press('Home');
  await expect(position).toHaveText(`0 / ${numbers.length}`);
  await page.getByLabel('Speed').selectOption('2');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(position).toHaveText(`${numbers.length} / ${numbers.length}`, { timeout: 30_000 });
  for (const plot of ['atlas', 'scout', 'echo', 'treasury']) {
    await expect(buildings.locator(`[data-plot="${plot}"]`)).toHaveAttribute('data-state', 'done');
  }
  await page.screenshot({ path: 'test-results/city-final.png', fullPage: true });
  expect(pageErrors).toEqual([]);
});
