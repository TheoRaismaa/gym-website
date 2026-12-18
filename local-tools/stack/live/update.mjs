// Publishes a "new version" on the local server while the app is open, then updates with the button.
import { appendFile } from 'node:fs/promises';
import { chromium, devices, webkit } from '@playwright/test';
const invites = process.env.E2E_INVITES.split(',');
let failed = false;
const say = (ok, name, what, extra = '') => { failed ||= !ok; console.log(ok ? 'PASS' : 'FAIL', name, what, extra); };
for (const [i, [name, engine, device]] of [
  ['iphone', webkit, devices['iPhone 13']], ['phone', chromium, devices['Pixel 7']], ['computer', chromium, { viewport: { width: 1280, height: 800 } }],
].entries()) {
  const browser = await engine.launch();
  const page = await (await browser.newContext({ ...device, baseURL: 'http://localhost:4173' })).newPage();
  const ready = () => page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const publish = async () => { await appendFile('/dist/sw.js', `\n// ${Date.now()}`); await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); }); };
  const button = page.getByRole('button', { name: 'Update now' });
  const measure = async (where) => {
    await button.waitFor({ timeout: 15000 });
    const b = await button.boundingBox(), nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox().catch(() => null), h = page.viewportSize().height;
    const limit = where === 'app' && name !== 'computer' ? nav.y : h;
    say(b.height >= 48 && b.y > h * 0.6 && b.y + b.height <= limit, name, `button is low and fully visible (${where})`, `${Math.round(b.y)}-${Math.round(b.y + b.height)} of ${h}, ${Math.round(b.height)} high`);
    await page.screenshot({ path: `/out/update-${name}-${where}.png` });
    const top = await button.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
    say(top, name, `nothing covers it (${where})`);
    await page.evaluate(() => { window.old = true; });
    await button.click();
    await page.waitForFunction(() => !window.old, null, { timeout: 15000 });
    await page.waitForTimeout(1500);
    say(await button.count() === 0, name, `updates and the message is gone (${where})`);
  };
  await page.goto('/'); await ready(); await page.reload(); await ready();
  await publish(); await measure('login');
  await page.getByRole('button', { name: 'I have an invite code' }).click();
  await page.getByLabel('Invite code').fill(invites[i]);
  await page.getByLabel('Email').fill(`update-${crypto.randomUUID()}@example.test`);
  await page.getByLabel(/^Password/).fill(crypto.randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByText('0 workouts this week').waitFor();
  await publish(); await measure('app');
  await page.getByText('0 workouts this week').waitFor();
  say(true, name, 'still logged in afterwards');
  await browser.close();
}
process.exit(failed ? 1 : 0);
