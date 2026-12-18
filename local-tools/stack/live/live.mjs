import { chromium, webkit, devices } from '@playwright/test';
const URL_ = 'https://theoraismaa.github.io/gym-website/';
async function run(name, type, device) {
  const out = [], bad = [];
  const ok = (label, pass, info = '') => { out.push(`${pass ? 'PASS' : 'FAIL'} ${name}: ${label} ${info}`); if (!pass) process.exitCode = 1; };
  const browser = await type.launch();
  try {
    const context = await browser.newContext(device), page = await context.newPage();
    page.on('pageerror', (e) => bad.push(e.message));
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/auth/v1/token')) bad.push(`${r.status()} ${r.url()}`); });
    await page.goto(URL_);
    await page.getByRole('heading', { name: 'Ironlog' }).waitFor();
    ok('login page opens', true);
    ok('connected to a database', !(await page.getByText('isn’t connected').count()));
    // An account that doesn't exist: proves the live app reaches the login service, and creates nothing.
    await page.getByLabel('Email').fill('nobody@example.test');
    await page.getByLabel(/^Password/).fill('not-a-real-account');
    await page.getByRole('button', { name: 'Log in' }).click();
    const alert = page.getByRole('alert'); await alert.waitFor();
    ok('login service answers', (await alert.textContent()).includes('don’t match'), `("${await alert.textContent()}")`);
    const manifest = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]').href; const m = await (await fetch(l)).json(); return { display: m.display, start: new URL(m.start_url, l).href, icons: (await Promise.all(m.icons.map(async (i) => (await fetch(new URL(i.src, l))).ok))).every(Boolean) }; });
    ok('installable', manifest.display === 'standalone' && manifest.start === URL_ && manifest.icons, JSON.stringify(manifest));
    const state = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state);
    const until = Date.now() + 30000;
    while ((await state()) !== 'activated' && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
    ok('stored for offline use before login', (await state()) === 'activated');
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('heading', { name: 'Ironlog' }).waitFor();
    ok('reopens offline after one visit', true);
    const second = await context.newPage();
    await second.goto(URL_);
    await second.getByRole('heading', { name: 'Ironlog' }).waitFor();
    ok('opens offline in a new tab', true);
    ok('no errors or missing files', bad.length === 0, bad.join('; '));
  } catch (e) { ok('run', false, e.message.slice(0, 500)); }
  await browser.close();
  console.log(out.join('\n'));
}
await Promise.all([run('iPhone (WebKit)', webkit, devices['iPhone 13']), run('computer (Chromium)', chromium, { viewport: { width: 1280, height: 800 } })]);
