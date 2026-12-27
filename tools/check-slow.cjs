// A race that everybody plays at their own time, in real browsers against `npm start`: node tools/check-slow.cjs [address] [folder for pictures]
// Needs Playwright (npm i -g playwright). Costs no wrong try. Exits with 1 when something is wrong.
const { chromium } = require(`${require('child_process').execSync('npm root -g').toString().trim()}/playwright`);
const assert = require('node:assert/strict');
const at = process.argv[2] || 'http://localhost:8787', out = process.argv[3];
const RIGHT = { 'How many bones does': '206', 'Which is the longest': 'The thigh bone (femur)', 'Which is the smallest': 'The stapes, in the middle ear', 'How many bones are': '7', 'What are the two': 'Ulna and radius', 'How many pairs': '12', 'What do bones': 'Blood cells', 'Which bone protects': 'The kneecap (patella)' };

(async () => {
  const browser = await chromium.launch(), errors = [];
  const come = async (context) => {
    const page = await context.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${at}/#race`); await page.waitForSelector('#open'); return page;
  };
  const person = (width = 1280, height = 900) => browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const shot = (page, name) => out && page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  const open = async (page) => { await page.click('[data-slow]'); await page.waitForSelector('#slBack'); };
  /** Answers questions `from` to `to`, the first `good` of all eight right. */
  const answer = async (page, from, to, good, keys) => {
    for (let q = from; q <= to; q++) {
      await page.click('#slNext'); await page.waitForSelector('#opt0:not([disabled])'); assert.equal(await page.locator('#secs, .time').count(), 0, 'no clock');
      assert.match(await page.textContent('#panel .note'), new RegExp(`Question ${q} of 8`));
      const text = await page.textContent('#panel h2'), want = RIGHT[Object.keys(RIGHT).find((k) => text.startsWith(k))];
      const right = (await page.$$eval('.opts span', (e) => e.map((x) => x.textContent))).indexOf(want); assert.ok(right >= 0, text);
      const i = q <= good ? right : (right + 1) % 4;
      if (keys) await page.keyboard.press(String(i + 1)); else await page.click(`#opt${i}`);
      await page.waitForSelector('.opts .yes'); assert.equal(await page.locator('.opts .bad').count(), q <= good ? 0 : 1);
    }
  };
  const ranking = (page) => page.$$eval('#panel ol:first-of-type li', (e) => e.map((li) => li.children[1].textContent + ' ' + parseInt(li.children[2].textContent, 10)));
  const guest = async (context, name, code, pin) => {
    const page = await come(context); await page.goto(`${at}/#join=${code}`); await page.reload(); await page.waitForSelector('#open');
    await page.fill('#me', name); if (!await page.inputValue('#code')) await page.fill('#code', code); await page.fill('#pin', pin); await page.click('#join button'); await page.waitForSelector('#slBack');
    return page;
  };

  // 1. The first player opens a race, starts alone, stops in the middle and closes the page
  const laci = await person(); let a = await come(laci);
  await a.fill('#me', 'Laci'); assert.equal(await a.locator('#rooms, #pub').count(), 0); await shot(a, 'slow-start'); await a.click('#open');
  await a.waitForSelector('#pinShown'); const code = (await a.textContent('.code')).replace(/\D/g, ''), pin = (await a.textContent('#pinShown')).replace(/\D/g, '');
  assert.match(code, /^9\d{31}$/); assert.match(pin, /^\d{32}$/); assert.match(await a.textContent('#head'), /from memory/); assert.doesNotMatch(await a.textContent('#panel'), /20 seconds/); await shot(a, 'slow-room');
  await answer(a, 1, 3, 5, true); await a.close();
  a = await come(laci); await a.waitForFunction(() => /answered 3 of 8/.test(document.querySelector('#races')?.textContent)); await shot(a, 'slow-list'); await open(a);
  await a.waitForSelector('.opts .yes'); await answer(a, 4, 8, 5);
  assert.deepEqual(await ranking(a), ['Laci 5']); assert.match(await a.textContent('#panel'), /order so far/); await a.close();

  // 2. The second one asks while nobody is there, and is let in later from any tab
  const maci = await person(375, 800); let b = await guest(maci, 'Maci', code, pin);
  assert.match(await b.textContent('#panel'), /Your request stays/); await shot(b, 'slow-door'); await b.close();
  a = await come(laci); await a.click('#n-film'); await a.waitForSelector('#knock [data-let]'); assert.match(await a.textContent('#knock'), /Maci wants to join/);
  await a.click('#knock [data-let]'); await a.waitForSelector('#knock [data-let]', { state: 'detached' });
  b = await come(maci); await open(b); await b.waitForSelector('#slNext');
  assert.equal(await b.locator('#pinShown').count(), 0, 'only the host sees code 2'); assert.match(await b.textContent('#panel'), /Laci\s*has finished/); assert.equal((await b.textContent('#k0')), '…', 'no lamps before the end');
  await answer(b, 1, 1, 7); assert.equal(await b.locator('#panel ol').count(), 0); await b.click('#slNext'); await b.waitForSelector('#opt0:not([disabled])'); await b.waitForTimeout(300); await shot(b, 'slow-ask-phone');
  assert.equal(await b.evaluate(() => document.documentElement.scrollWidth), 375);
  await b.reload(); await b.waitForSelector('#races'); await open(b); await b.waitForSelector('#opt0:not([disabled])'); // the open question is still there after closing the page
  { const text = await b.textContent('#panel h2'), want = RIGHT[Object.keys(RIGHT).find((k) => text.startsWith(k))]; await b.click(`#opt${(await b.$$eval('.opts span', (e) => e.map((x) => x.textContent))).indexOf(want)}`); await b.waitForSelector('.opts .yes'); }
  await answer(b, 3, 8, 7);
  assert.deepEqual(await ranking(b), ['Maci 7', 'Laci 5'], 'the second one sees one and two'); await shot(b, 'slow-two-phone');

  // 3. The third one: now all three see three
  const zoli = await person(); const c = await guest(zoli, 'Zoli', code, pin);
  // The bar of the host: switch on top, "Let in" below it, both on the screen on every tab, in full screen and on a phone, and nothing under it is hidden
  await a.reload(); await a.waitForSelector('#knock [data-let]');
  const bar = async (where) => {
    await a.waitForTimeout(120);
    const got = await a.evaluate(() => {
      const box = (s) => document.querySelector(s)?.getBoundingClientRect(), on = (s) => { const e = document.querySelector(s), b = box(s), x = b.x + b.width / 2, y = b.y + b.height / 2; return y > 0 && y < innerHeight && e.contains(document.elementFromPoint(x, y)); }, res = [];
      for (const y of [0, document.body.scrollHeight]) { scrollTo(0, y); res.push(on('#gate'), on('#knock [data-let]'), box('#gate').bottom <= box('#knock [data-let]').top); }
      scrollTo(0, 0); const first = [...document.querySelectorAll('#title,#full,#nav button,#langs button,#stage')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().top);
      return [...res, Math.min(...first) >= box('#knock').bottom - 1, document.documentElement.scrollWidth <= innerWidth];
    });
    assert.ok(got.every(Boolean), `${where}: ${got}`);
  };
  for (const [w, h] of [[1280, 900], [375, 740]]) {
    await a.setViewportSize({ width: w, height: h });
    for (const tab of ['own', 'race', 'film', 'try', 'facts']) { await a.click(`#n-${tab}`); await bar(`${tab} ${w}`); if (await a.isVisible('#full')) { await a.click('#full'); await bar(`${tab} ${w} full screen`); await a.click('#full'); } }
  }
  await a.setViewportSize({ width: 1280, height: 900 }); await a.click('#n-film'); await a.click('#toRace'); await a.waitForSelector('#slBack'); await a.click('#slBack'); // straight to the race
  await a.click('#n-race'); await a.reload(); await a.waitForSelector('#knock [data-let]'); await a.click('#knock [data-let]'); await a.waitForSelector('#knock [data-let]', { state: 'detached' }); await open(a);
  await a.waitForFunction(() => /Still to finish: 1/.test(document.querySelector('#panel').textContent)); assert.deepEqual(await ranking(a), ['Maci 7', 'Laci 5']);
  await c.reload(); await c.waitForSelector('#races'); await open(c); await c.waitForSelector('#slNext'); await answer(c, 1, 8, 6);
  const three = ['Maci 7', 'Zoli 6', 'Laci 5']; assert.deepEqual(await ranking(c), three); assert.match(await c.textContent('#panel'), /order so far/, 'nobody has won while others may still come'); await shot(c, 'slow-three');
  for (const p of [a, b]) { await p.reload(); await p.waitForSelector('#races'); await open(p); await p.waitForFunction(() => document.querySelectorAll('#panel ol:first-of-type li').length === 3); assert.deepEqual(await ranking(p), three); assert.equal(await p.locator('.opts').count(), 0, 'later only the result shows'); }
  // The switch at the top: green ON, red OFF, only for the host. Closed means a winner; it can be opened again
  assert.equal(await b.locator('#gate').count(), 0); assert.match(await b.textContent('#panel'), /The race is open/);
  const colour = () => a.$eval('#gate', (e) => { const [r, g] = getComputedStyle(e).backgroundImage.match(/\d+/g).map(Number); return [e.textContent, e.getAttribute('aria-checked'), g > r ? 'green' : 'red', getComputedStyle(e).opacity]; });
  assert.deepEqual(await colour(), ['Race: ON', 'true', 'green', '1']); await shot(a, 'slow-on');
  await a.click('#gate'); await a.waitForSelector('#gate.shut'); assert.deepEqual(await colour(), ['Race: OFF', 'false', 'red', '1']); await shot(a, 'slow-off');
  assert.match(await a.textContent('#panel'), /Maci won!/); assert.equal(await a.locator('#pinShown').count(), 0);
  await b.reload(); await b.waitForSelector('#races'); await open(b); await b.waitForFunction(() => /You won!/.test(document.querySelector('#panel').textContent)); assert.match(await b.textContent('#panel'), /host has closed/); await shot(b, 'slow-final-phone');
  const late = await come(await person()); await late.fill('#code', code); await late.fill('#pin', pin); await late.click('#join button'); await late.waitForFunction(() => /closed now/.test(document.querySelector('p.no')?.textContent)); await late.close();
  await a.click('#gate'); await a.waitForSelector('#gate.on'); await a.waitForSelector('#pinShown');
  assert.equal(await a.$$eval('.tw', (e) => e.map((t) => t.querySelectorAll('.lamp.on').length).join()), '5,7,6');

  // A refused guest, a lost connection, and deleting
  const eva = await person(), d = await guest(eva, '<b>Eva', code, pin);
  await a.reload(); await a.waitForSelector('#knock [data-refuse]'); assert.equal(await a.locator('#knock b b').count(), 0); await a.click('#knock [data-refuse]'); await a.waitForSelector('#knock [data-let]', { state: 'detached' });
  await d.reload(); await d.waitForFunction(() => document.querySelector('#open') && !document.querySelector('#races'));
  await b.route('**/api/slow', (r) => r.abort()); await b.click('#slBack'); await open(b); await b.waitForSelector('p.no:not(:empty)', { timeout: 8000 }); assert.match(await b.textContent('p.no'), /could not be reached/);
  await b.unroute('**/api/slow'); assert.deepEqual(await ranking(b), three, 'the result stays on the screen');
  await a.waitForSelector('#races'); await open(a); await a.click('#slQuit'); await a.click('#slQuit'); await a.waitForFunction(() => document.querySelector('#open') && !document.querySelector('#races'));
  await b.reload(); await b.waitForFunction(() => document.querySelector('#open') && !document.querySelector('#races')); // deleted for everybody
  assert.deepEqual(errors, []);
  console.log('slow ok');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
