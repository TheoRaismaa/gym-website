import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const order = ['iphone-webkit', 'phone-chromium', 'desktop-chromium'];
const invites = (process.env.E2E_INVITES ?? '').split(',');

async function check(page: Page, name: string) {
  // Nothing may be wider than the screen, and no serious accessibility problem may be present.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
}

const dock = (page: Page) => page.getByRole('complementary', { name: 'Current set' });

test('logs a workout offline and shows it on another device', async ({ page, context, browser }) => {
  const project = test.info().project.name;
  const email = `${project}-${Date.now()}@example.test`;
  const password = crypto.randomUUID();

  const crashes: string[] = [];
  page.on('pageerror', (error) => crashes.push(error.message));
  await page.goto('/');
  await check(page, '1-login');
  // Offline use must be prepared already here, before logging in.
  // (waitForFunction would not work: it takes the promise itself as a yes.)
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 20_000 })
    .toBe('activated');
  await page.getByRole('button', { name: 'I have an invite code' }).click();
  await page.getByLabel('Invite code').fill(invites[order.indexOf(project)]);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await page.getByRole('button', { name: 'Add Upper / lower' }).click();
  await expect(page.getByRole('heading', { name: 'Upper 1' })).toBeVisible();
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  await check(page, '2-today');
  await page.goto('/#/exercises');
  await expect(page.getByRole('button', { name: 'Favorite: Hip thrust' })).toHaveAttribute('aria-pressed', 'true');
  await check(page, '3-exercises');
  await page.goto('/#/exercises/cable-lateral-raise');
  await expect(page.getByRole('link', { name: 'Search TikTok' })).toBeVisible();
  await check(page, '4-exercise');
  await page.goto('/#/routines/starter-ul-u1');
  await expect(page.getByText('Suggestion').first()).toBeVisible();
  await check(page, '5-routine');

  // Offline from here. A full reload proves the app itself opens without a connection.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.goto('/');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/^Offline/)).toBeVisible();
  await page.getByRole('button', { name: 'Start Upper 1' }).click();

  const weight = page.getByLabel('Weight in kg');
  await weight.fill('62,5');
  await page.getByRole('button', { name: 'Complete set' }).click();
  await expect(page.getByRole('group', { name: 'Rest timer' })).toBeVisible();
  await expect(weight).toHaveValue('62.5'); // carried over to set 2
  await page.getByRole('button', { name: 'More: Reps' }).click();
  await check(page, '6-workout');

  // A refresh halfway keeps the workout, the edit and the running timer.
  await page.reload();
  await expect(page.getByText('1 of 23 sets done')).toBeVisible();
  await expect(page.getByLabel('Reps', { exact: true })).toHaveValue('7');
  await expect(page.getByRole('group', { name: 'Rest timer' })).toBeVisible();
  await page.getByRole('button', { name: 'Complete set' }).click();
  await expect(page.getByText('2 of 23 sets done')).toBeVisible();

  // Leaving the workout never traps or loses it.
  await page.getByRole('link', { name: /Back to Today/ }).click();
  await page.getByRole('link', { name: 'Resume Upper 1' }).click();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByText(/^Offline, \d+ changes saved here/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lower 1' })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();

  expect(crashes).toEqual([]);

  // A second device with nothing on it.
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1280, height: 800 } });
  const computer = await other.newPage();
  await computer.goto('/');
  await computer.getByLabel('Email').fill(email);
  await computer.getByLabel(/^Password/).fill(password);
  await computer.getByRole('button', { name: 'Log in' }).click();
  await expect(computer.getByRole('heading', { name: 'Lower 1' })).toBeVisible();
  await expect(computer.getByRole('listitem').filter({ hasText: 'Upper 1' })).toHaveCount(1);

  // Last time's numbers are there, set by set.
  await computer.getByRole('button', { name: 'Start an empty workout' }).click();
  await dock(computer).getByRole('button', { name: 'Add exercise' }).click();
  await computer.getByRole('dialog').getByRole('button', { name: /^Bench press/ }).click();
  await expect(computer.getByText('Last 62.5 kg × 6')).toBeVisible();
  await expect(computer.getByText('Last 62.5 kg × 7')).toBeVisible();
  await expect(computer.getByLabel('Weight in kg')).toHaveValue('62.5');
  await other.close();
});
