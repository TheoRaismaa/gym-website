import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const order = ['iphone-webkit', 'phone-chromium', 'desktop-chromium'];
const invites = (process.env.E2E_INVITES ?? '').split(',');

async function check(page: Page, name: string) {
  // Nothing may be wider than the screen, and no serious accessibility problem may be present.
  const wide = await page.evaluate(() => [
    ...[document.documentElement, ...document.querySelectorAll('main')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.tagName),
    ...[...document.querySelectorAll('input:not([type=radio]), select, button')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => e.outerHTML.slice(0, 80)),
  ]);
  expect(wide, `${name} is wider than the screen`).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  // On phones the content scrolls inside the app, so the screen is made tall enough to show all of it.
  const size = page.viewportSize()!;
  const hidden = await page.evaluate(() => {
    const main = document.querySelector('.app > main');
    return main ? main.scrollHeight - main.clientHeight : 0;
  });
  if (hidden > 0) await page.setViewportSize({ ...size, height: size.height + hidden });
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png`, fullPage: true });
  if (hidden > 0) await page.setViewportSize(size);
}

const dock = (page: Page) => page.getByRole('complementary', { name: 'Current set' });

test('logs a workout offline and shows it on another device', async ({ page, context, browser }) => {
  test.setTimeout(150_000); // one long story, with an accessibility check on every screen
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

  await expect(page.getByText('0 workouts this week')).toBeVisible();
  await check(page, '2a-today-new');
  await page.getByRole('link', { name: 'Choose a plan' }).click();
  await check(page, '2b-routines-new');
  // A plan added by mistake can be undone, back to the list of plans.
  await page.getByRole('button', { name: 'Add Full body A/B' }).click();
  await expect(page.getByRole('link', { name: /^Full body A/ })).toBeVisible();
  await page.getByRole('button', { name: 'Start over' }).click();
  await check(page, '2c-start-over');
  await page.getByRole('button', { name: 'Remove routines' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a plan' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Full body/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add Upper / lower' }).click();

  // The bottom bar stays exactly where it is on every tab.
  const bar = page.getByRole('navigation', { name: 'Main' });
  const places = new Set<string>();
  for (const tab of ['Routines', 'Muscles', 'Progress', 'Exercises', 'Today']) {
    await bar.getByRole('link', { name: tab }).click();
    await expect(page.getByRole('heading', { name: tab, level: 1 })).toBeVisible();
    places.add(JSON.stringify(await bar.boundingBox()));
    await page.mouse.wheel(0, 400).catch(() => {}); // not supported on the iPhone
    places.add(JSON.stringify(await bar.boundingBox()));
  }
  expect([...places]).toHaveLength(1);
  const box = (await bar.boundingBox())!;
  expect(box.y + box.height).toBe(page.viewportSize()!.height);

  await expect(page.getByRole('heading', { name: 'Upper 1' })).toBeVisible();
  await expect(page.getByText('7 exercises, 23 sets')).toBeVisible();
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  await check(page, '2-today');
  await page.goto('/#/exercises');
  const star = page.getByRole('button', { name: 'Favorite: Hip thrust' });
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await check(page, '3-exercises');
  await page.goto('/#/exercises/cable-lateral-raise');
  // Phones search in the TikTok app, computers on its website.
  const phone = await page.evaluate(() => /iPhone|Android/.test(navigator.userAgent));
  await expect(page.getByRole('link', { name: 'Search TikTok' })).toHaveAttribute('href', phone ? /^snssdk1233:/ : /^https:\/\/www\.tiktok\.com\/search/);
  await expect(page.getByRole('link', { name: 'Search on the web' }))
    .toHaveAttribute('href', 'https://www.google.com/search?q=Cable%20lateral%20raise%20exercise%20form');
  await expect(page.getByRole('img', { name: /Muscles trained by Cable lateral raise/ })).toHaveCount(2);
  await check(page, '4-exercise');
  // Built-in exercises can be changed, deleted and brought back.
  await page.goto('/#/exercises/pull-up');
  await page.getByRole('button', { name: 'Edit exercise' }).click();
  await page.getByRole('dialog').locator('select[name=load]').selectOption('added');
  await page.getByRole('button', { name: 'Save exercise' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit exercise' }).click();
  await expect(page.getByRole('dialog').locator('select[name=load]')).toHaveValue('added');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Delete exercise' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete exercise' }).click();
  await expect(page.getByRole('heading', { name: 'Exercises', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Pull-up/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Deleted exercises (1)' }).click();
  await check(page, '4b-deleted');
  await page.getByRole('button', { name: 'Restore Pull-up' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('link', { name: /^Pull-up/ })).toHaveCount(1);

  // A made-up keyboard: the field being typed in stays in the part of the screen that is left.
  if (project !== 'desktop-chromium') {
    const keyboard = (height: number) => page.evaluate((h) => {
      const view = window.visualViewport!;
      delete (view as { height?: number }).height;
      const full = view.height;
      if (h) Object.defineProperty(view, 'height', { configurable: true, value: full - h });
      view.dispatchEvent(new Event('resize'));
    }, height);
    const room = page.viewportSize()!.height - 320;
    const inSight = async (field: ReturnType<Page['getByLabel']>) => {
      await expect.poll(async () => {
        const at = (await field.boundingBox())!;
        return at.y >= 0 && at.y + Math.min(at.height, 60) <= room;
      }).toBe(true);
    };
    await page.goto('/#/exercises/pull-up');
    const rest = page.getByLabel('Rest after a set (seconds)');
    await rest.focus();
    await keyboard(320);
    await inSight(rest);
    await page.screenshot({ path: `test-results/shots/${project}-4c-keyboard-page.png` });
    await keyboard(0);
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    const steps = page.getByLabel('Instructions, one step per line');
    await steps.focus();
    await keyboard(320);
    await inSight(steps);
    await page.getByRole('dialog').locator('input[name=name]').focus(); // the next field, with the keyboard still open
    await inSight(page.getByRole('dialog').locator('input[name=name]'));
    await keyboard(0);
    await page.keyboard.press('Escape');
    await page.goto('/#/routines/starter-ul-u1');
    await page.getByRole('button', { name: 'Add exercise' }).click();
    const search = page.getByLabel('Search exercises');
    await search.focus();
    await keyboard(320);
    const before = (await search.boundingBox())!.y;
    await search.fill('plank');
    await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(1);
    expect((await search.boundingBox())!.y).toBe(before);
    await inSight(search);
    await page.screenshot({ path: `test-results/shots/${project}-4d-keyboard-search.png` });
    await keyboard(0);
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  }
  await page.goto('/#/routines/starter-ul-u1');
  await expect(page.getByText('Suggestion').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Muscles in this routine' })).toBeVisible();
  await check(page, '5-routine');
  // An exercise opens in a panel, where its sets and place in the workout can be changed.
  const bench = page.getByRole('region', { name: 'Chest' }).getByRole('button', { name: 'Change Bench press' });
  await bench.click();
  await page.getByRole('dialog').getByLabel('Sets').fill('5');
  await page.getByRole('dialog').getByRole('button', { name: 'Move Bench press down' }).click();
  await expect(page.getByText('Number 2 of 7 in the workout')).toBeVisible();
  await check(page, '5a-routine-exercise');
  await page.getByRole('dialog').getByLabel('Lowest reps').fill('5');
  await page.keyboard.press('Escape');
  await expect(bench).toContainText('5 sets of 5–10 reps'); // what was still being typed is saved too
  await bench.click();
  await page.getByRole('dialog').getByLabel('Sets').fill('4');
  await page.getByRole('dialog').getByLabel('Lowest reps').fill('6');
  await page.getByRole('dialog').getByRole('button', { name: 'Move Bench press up' }).click();
  await expect(page.getByText('Number 1 of 7 in the workout')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(bench).toContainText('4 sets of 6–10 reps');
  await page.goto('/#/routines');
  await expect(page.getByRole('heading', { name: 'Muscles in the full rotation' })).toBeVisible();
  await check(page, '5b-rotation');

  // Offline from here. A full reload proves the app itself opens without a connection.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.goto('/');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/^Offline/)).toBeVisible();
  await page.getByRole('button', { name: 'Start Upper 1' }).click();

  const weight = page.getByLabel('Weight in kg');
  // Quick taps on + all count, and a double tap completes one set only.
  await weight.fill('55');
  await page.getByRole('button', { name: 'More: Weight (kg)' }).click({ clickCount: 3, delay: 5 });
  await expect(weight).toHaveValue('62.5');
  await weight.fill('');
  await weight.pressSequentially('62,5');
  await expect(weight).toHaveValue('62,5');
  await page.getByRole('button', { name: 'Complete set' }).dblclick({ delay: 5 });
  await expect(page.getByText('1 of 23 sets done')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete set' })).toBeFocused({ timeout: 3000 }).catch((error) => {
    if (project !== 'iphone-webkit') throw error; // Safari doesn't focus buttons that are tapped
  });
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

  // The muscle map works offline too. Two bench press sets: chest 2, triceps 1.
  await page.getByRole('navigation').getByRole('link', { name: 'Muscles' }).click();
  const choose = async (name: string) => {
    await page.getByRole('radio', { name, exact: true }).click();
    await expect(page.getByRole('radio', { name, exact: true })).toBeChecked();
    // Exactly the chosen one is lit, as it is drawn, not only as it is stored.
    const lit = () => page.getByRole('radio', { name, exact: true }).evaluate((input) =>
      [...input.closest('fieldset')!.querySelectorAll('label')]
        .filter((l) => getComputedStyle(l.querySelector('span')!).backgroundColor === 'rgb(241, 239, 233)').map((l) => l.textContent));
    expect(await lit()).toEqual([name]);
  };
  const muscle = (p: Page, name: string) => p.getByRole('listitem').filter({ has: p.getByText(name, { exact: true }) });
  await expect(muscle(page, 'Chest')).toContainText('2 sets');
  await expect(muscle(page, 'Triceps')).toContainText('1 set');
  await expect(muscle(page, 'Quads')).toContainText('0 sets');
  await check(page, '7-muscles');
  for (const figure of ['Woman', 'Man', 'Woman']) await choose(figure);
  await check(page, '8-muscles-woman');
  await expect(page.getByRole('region', { name: 'Chest' }).getByRole('link', { name: /^Bench press/ })).toContainText('2 sets');
  await choose('Custom');
  await expect(muscle(page, 'Chest')).toContainText('1 a week'); // two weeks by default
  await choose('Recovery');
  await expect(muscle(page, 'Chest')).toContainText(/About \d+%/);
  await check(page, '9-recovery');
  await page.getByRole('navigation').getByRole('link', { name: 'Today' }).click();
  await expect(page.getByText('1 workout this week')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Upper 1.* 2 sets, 8\d\d kg lifted/ })).toBeVisible();
  await check(page, '9b-today');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await check(page, '10-settings');

  // Clearing a number to type a new one isn't disturbed by the default coming back.
  await page.goto('/#/exercises/bench-press');
  const restField = page.getByLabel('Rest after a set (seconds)');
  await restField.fill('90');
  await restField.blur();
  await restField.fill('');
  await restField.pressSequentially('60');
  await restField.blur();
  await expect(restField).toHaveValue('60');
  await page.reload();
  await expect(restField).toHaveValue('60');

  // Logging out with unsent changes says so. Cancelled here.
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log out and erase this device' })).toBeVisible();
  await check(page, '10b-logout');
  await page.getByRole('button', { name: 'Cancel' }).click();

  // Progress, still offline: streak, calendar, the workout itself, charts and body weight.
  await page.getByRole('navigation').getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByText('1 week in a row')).toBeVisible();
  await expect(page.getByRole('cell', { name: /, 1 workout$/ })).toHaveCount(1);
  await check(page, '13-calendar');
  await page.getByRole('main').getByRole('link', { name: /Upper 1/ }).click();
  await page.getByRole('button', { name: /^Edit set 2, 62.5 kg × 7/ }).click();
  await page.getByRole('dialog').getByLabel('Reps').fill('8');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: /^Edit set 2, 62.5 kg × 8/ })).toBeVisible();
  await check(page, '14-history');
  await page.getByRole('main').getByRole('link', { name: 'Progress' }).click();
  await choose('Charts');
  await expect(page.getByRole('slider', { name: 'Training volume per week' })).toHaveAttribute('aria-valuetext', /^2 sets, week of/);
  await expect(page.getByRole('slider', { name: 'Bench press, best set per workout' })).toHaveAttribute('aria-valuetext', /^79.2 kg/);
  await check(page, '15-charts');
  await choose('Body');
  const [number, date] = [await page.getByLabel('Body weight (kg)').boundingBox(), await page.getByLabel('Date').boundingBox()];
  expect([date!.y, date!.height]).toEqual([number!.y, number!.height]);
  const day = (back: number) => page.evaluate((b) => {
    const d = new Date();
    d.setDate(d.getDate() - b);
    return d.toLocaleDateString('sv');
  }, back);
  for (const [back, kg] of [[9, '81,4'], [4, '80.9'], [0, '80.6']] as const) {
    await page.getByLabel('Body weight (kg)').fill(kg);
    await page.getByLabel('Date').fill(await day(back));
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('listitem').filter({ hasText: `${kg.replace(',', '.')} kg` })).toBeVisible();
  }
  const graph = page.getByRole('slider', { name: 'Body weight over time' });
  await expect(graph).toHaveAttribute('aria-valuetext', /^80.6 kg/);
  await graph.press('Home');
  await expect(graph).toHaveAttribute('aria-valuetext', /^81.4 kg/);
  await check(page, '16-body');
  await page.getByRole('navigation').getByRole('link', { name: 'Today' }).click();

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
  await expect(computer.getByRole('main').getByRole('link', { name: /^Upper 1/ })).toHaveCount(1);

  // Last time's numbers are there, set by set.
  await computer.getByRole('button', { name: 'Start an empty workout' }).click();
  await dock(computer).getByRole('button', { name: 'Add exercise' }).click();
  await computer.getByRole('dialog').getByRole('button', { name: /^Bench press/ }).click();
  await expect(computer.getByText('Last 62.5 kg × 6')).toBeVisible();
  await expect(computer.getByText('Last 62.5 kg × 8')).toBeVisible(); // as corrected in the history
  await expect(computer.getByLabel('Weight in kg')).toHaveValue('62.5');

  // The suggestion is offered, fills in on request, and can still be overridden.
  await expect(computer.getByText('Aim for: 62.5 kg × 7, 9, 9')).toBeVisible();
  await computer.getByRole('button', { name: 'Use suggestion for Bench press' }).click();
  await expect(computer.getByText('Filled in')).toBeVisible();
  await expect(computer.getByLabel('Reps', { exact: true })).toHaveValue('7');
  await computer.getByLabel('Weight in kg').fill('65');
  await computer.getByRole('button', { name: 'Complete set' }).click();
  await expect(computer.getByText(/Record: heaviest weight/)).toBeVisible();
  await check(computer, '11-records');
  // A short workout fits on the screen, without empty space to scroll through.
  expect(await computer.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);

  // The other device's workout is in this one's muscle map, together with the new set, and so is the chosen figure.
  await computer.goto('/#/muscles');
  await expect(muscle(computer, 'Chest')).toContainText('3 sets');
  await expect(computer.getByRole('radio', { name: 'Woman' })).toBeChecked();
  await check(computer, '12-muscles-computer');

  // Body weight arrived too, and the exports hold all of it.
  await computer.goto('/#/progress?view=body');
  await expect(computer.getByRole('slider', { name: 'Body weight over time' })).toHaveAttribute('aria-valuetext', /^80.6 kg/);
  await computer.goto('/#/settings');
  const download = async (name: string) => {
    const [file] = await Promise.all([computer.waitForEvent('download'), computer.getByRole('button', { name }).click()]);
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
  };
  const json = await download('Everything (JSON)');
  expect(json.name).toMatch(/^ironlog-everything-.*\.json$/);
  const { tables } = JSON.parse(json.text);
  expect(tables.body_measurements).toHaveLength(3);
  expect(tables.sets.filter((s: { completed_at: string | null }) => s.completed_at)).toHaveLength(3);
  expect(tables.routines.filter((r: { deleted: boolean }) => !r.deleted)).toHaveLength(4);
  const csv = await download('Sets (CSV)');
  expect(csv.text).toContain(',Upper 1,Bench press,2,working,external,62.5,8,');
  expect((await download('Measurements (CSV)')).text).toContain(',Body weight,81.4,kg');

  // Logging out with everything synced removes the data from the device, and from other tabs.
  const tab = await other.newPage();
  await tab.goto('/');
  await expect(tab.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(computer.getByText('Synced', { exact: true })).toBeVisible();
  await computer.getByRole('button', { name: 'Log out' }).click();
  await computer.getByRole('dialog').getByRole('button', { name: 'Log out' }).click();
  await expect(computer.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(tab.getByRole('button', { name: 'Log in' })).toBeVisible();
  expect((await computer.evaluate(() => indexedDB.databases())).filter((d) => d.name?.startsWith('gym-'))).toEqual([]);
  await other.close();
});
