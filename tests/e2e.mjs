// Drives the real app in an iPhone-sized browser. Needs Playwright with Chromium: npm run test:e2e
// Two independent parts, flows and layout, run side by side; name one to run it alone.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
import { spawn } from 'node:child_process';
const PART = process.argv[2];
if (!PART) {
  const codes = await Promise.all(['flows', 'layout'].map(x => new Promise(ok => spawn(process.execPath, [process.argv[1], x], { stdio: 'inherit' }).on('close', ok))));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
let pw; try { pw = await import('playwright'); } catch { pw = createRequire('/')('playwright'); }
const { chromium, devices } = pw.default || pw;
const shots = process.env.SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const PORT = PART === 'layout' ? 4174 : 4173, URL_ = `http://127.0.0.1:${PORT}/`, server = await serve(PORT), browser = await chromium.launch();
const { defaultBrowserType, ...phone } = devices['iPhone 13'];
const ctx = await browser.newContext({ ...phone, locale: 'en-GB', acceptDownloads: true }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
const errors = [], outside = [];
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
p.on('request', r => { if (!r.url().startsWith(URL_) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
const clean = s => s.replace(/[\u00a0\s]+/g, ' ').trim(), text = async s => clean(await p.locator(s).first().innerText());
const act = (a, x = '') => p.locator(`[data-act="${a}"]${x}`).first().click(), nav = async n => { await p.locator('#nav a', { hasText: n }).click(); await p.locator('#nav a[aria-current]', { hasText: n }).waitFor(); };
const shot = async n => { if (shots) { await p.waitForTimeout(350); await p.screenshot({ path: `${shots}/${n}.png` }); } };
const noScroll = async w => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways scroll: ${w}`);
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const add = async ({ type, sum, title, cat, date, dir }) => {
  await act('add'); if (type) await p.check(`#x-${type}`, { force: true }); await p.fill('#x-sum', sum); if (title) await p.fill('#x-title', title);
  if (cat) await p.check(`#${cat}`, { force: true }); if (dir) await p.check(`#x-dir-${dir}`, { force: true }); if (date) await p.fill('#x-date', date);
  await p.click('#x-save'); await p.waitForSelector('#sheet', { state: 'hidden' });
};
const step = async (n, f) => { try { await f(); console.log(`ok   ${PART}: ${n}`); } catch (e) { console.log('FAIL ' + n + '\n' + e.stack); if (shots) await p.screenshot({ path: `${shots}/FAIL-${PART}.png` }); process.exitCode = 1; throw e; } };

try {
  await p.goto(URL_); await p.waitForSelector('.hero');
  if (PART === 'flows') {
  await step('empty start: zero balance, not connected', async () => { assert.equal(await text('#balance'), '0 ₸'); assert.match(await text('.seal'), /Not Connected/); await shot('01-empty'); });
  await step('form refuses a bad amount', async () => { await act('add'); await p.fill('#x-sum', 'abc'); await p.click('#x-save'); assert.match(await text('#x-err'), /greater than zero/); await p.fill('#x-sum', '-5'); await p.click('#x-save'); assert.match(await text('#x-err'), /greater than zero/); await act('closeSheet'); });
  await step('add income, expense, transfers', async () => {
    await add({ type: 'income', sum: '100 000', title: 'Pay', cat: 'x-inc-salary' });
    await act('add'); await p.fill('#x-sum', '1 500,50'); await p.fill('#x-title', 'Magnum'); assert.ok(await p.isChecked('#x-cat-food'), 'category is suggested'); await shot('02-form'); await p.click('#x-save'); await p.waitForSelector('#sheet', { state: 'hidden' });
    await add({ type: 'transfer', sum: '20000', title: 'Deposit', dir: 'out' }); await add({ type: 'transfer', sum: '7777', dir: 'neutral' });
    assert.equal(await text('#balance'), '78 499,50 ₸'); assert.equal(await text('#m-income'), '100 000 ₸'); assert.equal(await text('#m-expense'), '1 500,50 ₸'); assert.equal(await text('#m-net'), '+98 499,50 ₸');
    assert.match(await text('.seal'), /Manual Import/); assert.equal(await p.locator('#recent .row').count(), 4);
  });
  await step('edit', async () => { await p.locator('.row', { hasText: 'Magnum' }).click(); assert.equal(await p.inputValue('#x-sum'), '1500.5'); await p.fill('#x-sum', '2000'); await p.fill('#x-note', '<img src=x onerror=alert(1)>'); await p.click('#x-save'); await p.waitForSelector('#sheet', { state: 'hidden' }); assert.equal(await text('#balance'), '78 000 ₸'); assert.equal(await p.locator('#view img').count(), 0); });
  await step('delete asks first, and can be undone', async () => {
    await p.locator('.row', { hasText: 'Magnum' }).click(); await act('removeTx'); await p.click('[data-answer="0"]'); assert.ok(await p.locator('#sheet').isVisible());
    await act('removeTx'); await p.click('[data-answer="1"]'); await p.waitForSelector('#sheet', { state: 'hidden' }); assert.equal(await text('#balance'), '80 000 ₸');
    await act('undelete'); await p.waitForFunction(() => document.querySelector('#balance').textContent.startsWith('78')); });
  await step('a future operation waits', async () => { await add({ sum: '500', title: 'Later', cat: 'x-cat-other', date: iso(3) }); assert.equal(await text('#balance'), '78 000 ₸'); });
  await step('hide balance masks every sum and is remembered', async () => {
    await act('hide'); await p.waitForSelector('body.hush'); for (const t of ['Treasury', 'History', 'Analytics', 'Goals', 'Settings']) { await nav(t); const s = await p.locator('#view').innerText(); assert.doesNotMatch(s, /\d[\d\s\u00a0,]*₸/, t); }
    await nav('Treasury'); await shot('03-hidden'); await p.reload(); await p.waitForSelector('.hero'); assert.equal(await text('#balance'), '•••• ₸'); await act('hide'); await p.waitForSelector('body:not(.hush)'); assert.equal(await text('#balance'), '78 000 ₸'); });
  await step('data survives a restart of the page', async () => { const q = await ctx.newPage(); await q.goto(URL_); await q.waitForSelector('#balance'); assert.equal(clean(await q.locator('#balance').innerText()), '78 000 ₸'); await q.close(); });
  await step('an unfinished form survives a reload', async () => { await act('add'); await p.check('#x-income', { force: true }); await p.fill('#x-sum', '4321'); await p.waitForTimeout(300); await p.reload(); await p.waitForSelector('#sheet[open]'); assert.equal(await p.inputValue('#x-sum'), '4321'); assert.ok(await p.isVisible('#x-incs')); await act('closeSheet'); await p.reload(); await p.waitForSelector('.hero'); assert.ok(!await p.isVisible('#sheet')); });
  await step('import a PDF statement: preview, duplicates, undo', async () => {
    await nav('Settings'); await act('import'); await p.setInputFiles('#i-file', 'tests/fixtures/statement-invented.pdf'); await p.waitForSelector('#i-body .imp', { timeout: 20000 });
    assert.equal(await p.locator('.imp').count(), 6); assert.match(await text('#i-body'), /6 operations found/); await shot('04-import');
    await p.selectOption('[data-cat="4"]', 'expense:Health'); await act('impSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    await nav('Treasury'); assert.equal(await text('#balance'), '356 900 ₸');
    await nav('Settings'); await act('import'); await p.setInputFiles('#i-file', 'tests/fixtures/statement-invented.pdf'); await p.waitForSelector('#i-body .imp'); assert.equal(await p.locator('.tag', { hasText: 'Already recorded' }).count(), 6); assert.ok(await p.isDisabled('[data-act="impSave"]')); await act('closeSheet');
    await act('undoImport'); await p.click('[data-answer="1"]'); await p.waitForSelector('#ask', { state: 'hidden' }); await nav('Treasury'); assert.equal(await text('#balance'), '78 000 ₸'); });
  await step('import CSV with no known headers: columns can be chosen', async () => {
    await nav('Settings'); await act('import'); await p.setInputFiles('#i-file', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from(`foo;bar;baz\n${iso(0)};Wolt;3000\n${iso(0)};Taxi;1500`) }); await p.waitForSelector('#i-body .imp');
    assert.match(await text('#i-body'), /does not say which sums are income/); await p.selectOption('#i-unsigned', 'income'); assert.match(await text('.imp .m'), /\+3 000/); await p.selectOption('#i-unsigned', 'expense'); await act('impSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    await act('import'); await p.setInputFiles('#i-file', { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('nothing') }); await p.waitForFunction(() => document.querySelector('#i-err').textContent); assert.match(await text('#i-err'), /No operations/); await act('closeSheet'); });
  await step('history: search, filters, sorting', async () => {
    await nav('History'); assert.equal(await p.locator('#hist .row').count(), 7); await p.fill('#h-q', 'wolt'); assert.equal(await p.locator('#hist .row').count(), 1); await p.fill('#h-q', '20000'); assert.equal(await p.locator('#hist .row').count(), 1); await p.fill('#h-q', '');
    await act('htype', '[data-v="transfer"]'); assert.equal(await p.locator('#hist .row').count(), 2); await act('htype', '[data-v=""]');
    await p.click('#h-more summary'); await p.selectOption('#h-cat', 'Food'); assert.equal(await p.locator('#hist .row').count(), 2); await act('resetFilters'); await p.selectOption('#h-sort', 'high'); assert.match(await text('#hist .row'), /Pay/);
    await p.fill('#h-from', iso(1)); assert.equal(await p.locator('#hist .row').count(), 1); await act('resetFilters'); await shot('05-history'); });
  await step('budgets and warnings at 75, 90 and 100%', async () => {
    await nav('Analytics'); await act('aseg', '[data-v="budgets"]'); await act('budget'); await p.fill('#b-total', '10000'); await p.fill('#b-Food', '100000'); await p.click('#f-budget .btn.main'); await p.waitForSelector('#sheet', { state: 'hidden' });
    for (const [sum, want] of [['1000', '75'], ['1500', '90'], ['1500', '105']]) { await nav('Treasury'); await add({ sum, title: 'Thing', cat: 'x-cat-other' }); assert.match(await text('.toast'), new RegExp(`Monthly budget: ${want}% used`)); }
    assert.match(await text('.alert'), /105%/); await act('toBudgets'); assert.match(await text('#budgets'), /Over by 500 ₸/); await shot('06-budget'); });
  await step('goals: create, fill from balance, fill directly, take out, complete', async () => {
    await nav('Goals'); await act('goalNew'); await p.fill('#e-name', 'New MacBook'); await p.fill('#e-target', '10000'); await p.fill('#e-date', iso(60)); await p.click('#f-goalEdit .btn.main'); await p.waitForSelector('.goal'); await p.click('.goal');
    await p.fill('#g-sum', '4000'); await p.click('[value="in"]'); await p.waitForFunction(() => /40%/.test(document.querySelector('#sheet').innerText)); await p.fill('#g-sum', '99999'); await p.click('[value="out"]'); assert.match(await text('#g-err'), /holds only 4 000/);
    await p.fill('#g-sum', '1000'); await p.uncheck('#g-move'); await p.click('[value="out"]'); await p.waitForFunction(() => /30%/.test(document.querySelector('#sheet').innerText)); await shot('07-goal');
    await p.uncheck('#g-move'); await p.fill('#g-sum', '7000'); await p.click('[value="in"]'); await p.waitForFunction(() => /chest is full/.test(document.querySelector('#sheet').innerText)); await act('closeSheet');
    await nav('Treasury'); assert.equal(await text('#balance'), '65 500 ₸'); assert.equal(await text('#m-expense'), '10 500 ₸'); });
  let saved;
  await step('backup, erase, restore', async () => {
    await nav('Settings'); const [d] = await Promise.all([p.waitForEvent('download'), act('backup')]); saved = readFileSync(await d.path(), 'utf8'); assert.equal(JSON.parse(saved).goals.length, 1);
    await act('erase'); await p.click('[data-answer="1"]'); await p.waitForFunction(() => document.querySelector('#balance')?.textContent.startsWith('0')); await nav('Settings');
    await act('restore'); await p.setInputFiles('#r-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await p.waitForFunction(() => document.querySelector('#r-err').textContent); assert.match(await text('#r-err'), /not a Forgotten Treasury backup/);
    await p.setInputFiles('#r-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(saved) }); await act('restoreDo', '[data-how="replace"]'); await p.waitForSelector('#sheet', { state: 'hidden' }); await nav('Treasury'); assert.equal(await text('#balance'), '65 500 ₸'); });
  await step('set the current balance', async () => { await nav('Settings'); await act('opening'); await p.fill('#o-sum', '200000'); await p.click('#f-opening .btn.main'); await p.waitForSelector('#sheet', { state: 'hidden' }); await nav('Treasury'); assert.equal(await text('#balance'), '200 000 ₸'); });
  await step('a refused save changes nothing and says so', async () => {
    await p.evaluate(() => { window._put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await act('add'); await p.fill('#x-sum', '5'); await p.click('#x-save'); await p.waitForFunction(() => document.querySelector('#x-err').textContent); assert.match(await text('#x-err'), /run out of storage/);
    await p.evaluate(() => { IDBObjectStore.prototype.put = window._put; }); await act('closeSheet'); assert.equal(await text('#balance'), '200 000 ₸'); });
  await step('works offline after the first visit', async () => { await p.evaluate(() => navigator.serviceWorker.ready); await ctx.setOffline(true); await p.reload(); await p.waitForSelector('#balance'); assert.equal(await text('#balance'), '200 000 ₸'); await nav('Settings'); await act('import'); await p.setInputFiles('#i-file', 'tests/fixtures/statement-invented.pdf'); await p.waitForSelector('#i-body .imp'); await act('closeSheet'); await ctx.setOffline(false); });
  } else {
  await step('sample data: charts, layout on narrow and wide screens', async () => {
    await act('sample'); await p.waitForSelector('#ch-days path', { state: 'attached' }); assert.match(await text('.seal'), /Not Connected/); await shot('08-treasury');
    await act('days', '[data-n="30"]'); const box = await p.locator('#ch-days svg').boundingBox(); await p.touchscreen.tap(box.x + box.width - 30, box.y + 60); assert.ok(await p.isVisible('#ch-days .tip'));
    for (const w of [320, 390, 430, 768, 1280]) { await p.setViewportSize({ width: w, height: 844 }); for (const t of ['Treasury', 'History', 'Analytics', 'Goals', 'Settings']) { await nav(t); if (t === 'Analytics') for (const v of ['budgets', 'spending']) { await act('aseg', `[data-v="${v}"]`); await noScroll(`${v} ${w}`); } await noScroll(`${t} ${w}`); if (shots && [320, 390, 1280].includes(w)) { await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/w${w}-${t}.png`, fullPage: true }); } } }
    await nav('Settings'); await act('clearSample'); await nav('Treasury'); await p.waitForSelector('.empty'); });
  }
  await step('no console errors, no request leaves the device', async () => { assert.deepEqual(errors, []); assert.deepEqual(outside, []); });
} catch { /* reported above */ } finally { await browser.close(); server.close(); }
