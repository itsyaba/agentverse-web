import { expect, test } from '@playwright/test';

/**
 * Fallback path: a phone-width browser without WebGL still gets the full mission state
 * from the accessible building list, with keyboard-operable replay and no horizontal scroll.
 */
test.use({ viewport: { width: 390, height: 844 } });

test('city without WebGL on a phone-width screen', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  // Report no WebGL context, as a browser with WebGL disabled would.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
      return (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  const email = `e2e-nogl-${Date.now()}-${Math.floor(Math.random() * 1e6)}@agentverse.test`;

  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('e2e-password-123456');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/missions$/);
  await page.getByLabel('Company name').fill('No GL Labs');
  await page.getByRole('button', { name: 'Create company' }).click();
  await page.getByLabel('Objective').fill('Summarize pricing pages of three project-management tools for freelancers.');
  await page.getByLabel('Budget cap').fill('0.5');
  // At the cap, so fixture payments are auto-approved and the mission runs unattended.
  await page.getByLabel('Auto-approve up to').fill('0.5');
  await page.getByRole('button', { name: 'Create mission' }).click();
  await page.getByRole('link', { name: /Summarize pricing pages/ }).first().click();
  await page.getByRole('button', { name: 'Start mission' }).click();
  await expect(page.getByTestId('event-feed').getByText('Mission completed')).toBeVisible({ timeout: 60_000 });

  await page.getByRole('link', { name: 'Open city' }).click();
  await expect(page.locator('.city-canvas')).toHaveAttribute('data-webgl', 'false');
  await expect(page.getByText(/3D view needs WebGL/)).toBeVisible();
  const buildings = page.getByRole('list', { name: 'Buildings' });
  for (const plot of ['atlas', 'scout', 'echo', 'treasury']) {
    await expect(buildings.locator(`[data-plot="${plot}"]`)).toHaveAttribute('data-state', 'done', { timeout: 15_000 });
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Replay works from the keyboard alone.
  const replay = page.getByRole('button', { name: 'Replay', exact: true });
  await replay.focus();
  await page.keyboard.press('Enter');
  const scrub = page.getByLabel('Replay position');
  await scrub.focus();
  await page.keyboard.press('Home');
  await expect(page.getByTestId('replay-position')).toHaveText(/^0 \/ \d+$/);
  await expect(buildings.locator('[data-plot="atlas"]')).toHaveAttribute('data-state', 'idle');
  await page.keyboard.press('End');
  await expect(buildings.locator('[data-plot="atlas"]')).toHaveAttribute('data-state', 'done');

  await page.screenshot({ path: 'test-results/city-no-webgl-mobile.png', fullPage: true });
  expect(pageErrors).toEqual([]);
});
