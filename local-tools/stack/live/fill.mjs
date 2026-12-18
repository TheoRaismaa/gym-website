import { chromium, devices } from '@playwright/test';
const browser = await chromium.launch();
// Made-up training, written straight into the local database of a throwaway account.
const seed = async () => {
  const name = (await indexedDB.databases()).map((d) => d.name).find((n) => n.startsWith('gym-'));
  const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = db.transaction(['workouts', 'workout_exercises', 'sets', 'body_measurements'], 'readwrite');
  const base = { updated_at: new Date().toISOString(), deleted: false };
  let k = 0;
  for (let back = 300; back >= 1; back--) {
    const at = new Date(); at.setDate(at.getDate() - back); at.setHours(18, 0, 0, 0);
    const t = at.getTime(), iso = (m) => new Date(t + m * 60000).toISOString();
    if (back % 4 === 0) tx.objectStore('body_measurements').put({ ...base, id: `w${back}`, metric: 'weight', value: Math.round((84 - (300 - back) * 0.012 + Math.sin(back) * 0.5) * 10) / 10, measured_on: at.toLocaleDateString('sv') });
    if (![0, 2, 5].includes(back % 7) || (back > 60 && back < 72)) continue;
    const w = `seed${back}`; tx.objectStore('workouts').put({ ...base, id: w, routine_id: null, name: ['Upper 1', 'Lower 1', 'Upper 2'][back % 3], notes: '', started_at: iso(0), finished_at: iso(65) });
    for (const [i, [ex, kg]] of [['bench-press', 60], ['linear-leg-press', 140], ['straight-arm-pulldown', 30]].entries()) {
      tx.objectStore('workout_exercises').put({ ...base, id: `${w}e${i}`, workout_id: w, exercise_id: ex, position: i + 1, rep_min: 8, rep_max: 12 });
      for (let s = 0; s < 3 + (back % 2); s++) tx.objectStore('sets').put({ ...base, id: `${w}e${i}s${s}`, workout_exercise_id: `${w}e${i}`, position: s + 1, kind: 'working', load_type: 'external', weight_kg: kg + Math.floor((300 - back) / 28) * 2.5, reps: 8 + (k++ % 5), duration_seconds: null, completed_at: iso(5 + i * 20 + s * 4) });
    }
  }
  await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
};
async function run(name, device, invite) {
  const page = await (await browser.newContext({ ...device, baseURL: 'http://localhost:4173' })).newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'I have an invite code' }).click();
  await page.getByLabel('Invite code').fill(invite);
  await page.getByLabel('Email').fill(`fill-${crypto.randomUUID()}@example.test`);
  await page.getByLabel(/^Password/).fill(crypto.randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByText('Synced', { exact: true }).waitFor();
  await page.goto('/#/routines'); await page.getByRole('button', { name: 'Add Upper / lower' }).click(); await page.getByText('Muscles in the full rotation').waitFor();
  await page.evaluate(seed);
  const grow = async () => {
    const more = await page.evaluate(() => { const m = document.querySelector('.app > main'); return m.scrollHeight - m.clientHeight; });
    const size = page.viewportSize(); if (more > 0) await page.setViewportSize({ ...size, height: size.height + more }); return () => page.setViewportSize(size);
  };
  await page.goto('/'); await page.reload(); await page.getByText('Last workout').waitFor();
  await page.screenshot({ path: `/out/${name}-today-screen.png` });
  { const back = await grow(); await page.screenshot({ path: `/out/${name}-today.png`, fullPage: true }); await back(); }
  for (const [tab, file, wait] of [['muscles', 'muscles', 'Muscles'], ['routines', 'routines', 'Muscles in the full rotation'], ['routines/starter-ul-u1', 'routine', 'Muscles in this routine']]) {
    await page.goto(`/#/${tab}`); await page.getByRole('heading', { name: wait }).waitFor(); await page.waitForTimeout(300);
    const back = await grow(); await page.screenshot({ path: `/out/${name}-${file}.png`, fullPage: true }); await back();
  }
  const shot = async (view, before) => {
    await page.goto(`/#/progress?view=${view}`); await page.reload();
    await page.getByRole(view === 'calendar' ? 'table' : 'slider').first().waitFor();
    await before?.();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const back = await grow(); await page.screenshot({ path: `/out/${name}-${view}.png`, fullPage: true }); await back();
    console.log(wide > 0 ? 'FAIL' : 'PASS', name, view, wide > 0 ? `scrolls sideways by ${wide}` : '');
  };
  await shot('calendar'); console.log(name, await page.getByRole('region', { name: 'Weekly streak' }).locator('p').first().textContent());
  await shot('charts', () => page.getByText('All', { exact: true }).click({ force: true }));
  await shot('body'); console.log(errors.length ? `FAIL ${errors}` : `PASS ${name} no errors`);
}
const [a, b] = process.env.E2E_INVITES.split(',');
await Promise.all([run('phone', devices['Pixel 7'], a), run('computer', { viewport: { width: 1280, height: 800 } }, b)]);
await browser.close();
