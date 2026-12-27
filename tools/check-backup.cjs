// Saving all sets to a file and loading it again, in a real browser, without a server: node tools/check-backup.cjs [folder for pictures]
const { chromium } = require('playwright'), assert = require('assert/strict'), path = require('path'), fs = require('fs');
const file = path.resolve(__dirname, '../public/index.html'), url = 'http://page.test/', shots = process.argv[2], KEY = 'lights-memory-v1', DAY = 864e5;

(async () => {
  const browser = await chromium.launch(), errors = [];
  const open = async (data, init) => {
    const p = await (await browser.newContext({ viewport: { width: 375, height: 800 }, locale: 'en-GB' })).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route(url + '**', (r) => new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: file, contentType: 'text/html' }) : r.fulfill({ json: { rooms: false } }));
    if (init) await p.addInitScript(init);
    await p.goto(url);
    if (data) { await p.evaluate(([k, d]) => localStorage.setItem(k, JSON.stringify(d)), [KEY, data]); await p.reload(); }
    await p.waitForSelector('#mat');
    return p;
  };
  const kept = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const load = async (p, content, input = '#bkFile') => { await p.setInputFiles(input, { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)) }); await p.waitForSelector('#file:not([disabled])', { state: 'attached' }); await p.waitForSelector('#bkSaid'); return p.textContent('#bkSaid'); };
  const shot = (p, name) => shots && p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  const set = (id, t, q = 'Q', more = {}) => ({ id, name: 'Set ' + id, t, last: null, list: [{ q: q + '1?', a: 'A', s: '', l: 1, d: 1, ...more }, { q: q + '2?', a: 'B', s: '' }] });
  const pack = (...sets) => ({ app: 'which-lights', version: 1, sets });

  // Make, answer, save, lose everything, load: all is back, with the day of the next round
  const round = async () => {
    const p = await open();
    assert.equal(await p.locator('#bkSave').count(), 0, 'nothing to save yet');
    await p.fill('#mat', 'One? = 1 | 2 | 3 | 4\nTwo? = 2 | 3 | 4 | 5'); await p.click('#make'); await p.click('#ownForm button.main'); await p.click('#knew'); await p.click('#other');
    assert.match(await p.textContent('#bkState.no'), /no saved file yet/);
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#bkSave')]);
    assert.match(d.suggestedFilename(), /^which-lights-\d{4}-\d\d-\d\d\.json$/);
    const text = fs.readFileSync(await d.path(), 'utf8'), before = await kept(p);
    await p.waitForSelector('#bkState:not(.no)'); assert.ok(before.kept > 0 && before.fresh === 0); await shot(p, 'saved');
    await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('#mat'); assert.equal(await p.locator('.set').count(), 0);
    assert.match(await load(p, text), /New sets: 1, brought up to date: 0, already here: 0/); await shot(p, 'loaded');
    const after = await kept(p); assert.deepEqual(after.sets[0].list, before.sets[0].list); assert.ok(after.sets[0].list[0].d > Date.now());
    assert.match(await load(p, text, '#file'), /New sets: 0, brought up to date: 0, already here: 1/, 'the other file button knows it too'); assert.equal(await p.locator('.set').count(), 1);
    await p.click('[data-ask]'); assert.equal(await p.textContent('#panel h2'), 'Two?', 'only the due question');
  };
  // Nothing on the page is lost: the set used last stays, and two sets with one id both stay
  const merge = async () => {
    const p = await open({ lang: 'en', sets: [set('a', 500), set('b', 100), set('c', 100)] });
    assert.match(await load(p, pack(set('a', 400, 'Q', { l: 9 }), set('b', 200, 'Q', { l: 9 }), set('c', 100, 'Other'), set('d', 1))), /New sets: 2, brought up to date: 1, already here: 1/);
    const got = (await kept(p)).sets; assert.equal(got.length, 5); assert.equal(new Set(got.map((o) => o.id)).size, 5);
    assert.deepEqual(got.slice(0, 3).map((o) => o.list[0].l), [1, 9, 1]);
  };
  // Files that are broken or written with bad intent
  const bad = async () => {
    const p = await open({ lang: 'en', sets: [set('a', 5)] }), before = (await kept(p)).sets;
    for (const x of ['', 'no json', '[]', 'null', '{"app":"which-lights","sets":5}', { app: 'other', sets: [set('z', 1)] }, pack(), pack(null, { list: [{ q: 1 }] })]) assert.match(await load(p, x), /Nothing was changed/, JSON.stringify(x));
    assert.deepEqual((await kept(p)).sets, before);
    const evil = '<img src=x onerror="window.hit=1">';
    await load(p, pack({ id: '"><b>', name: evil, last: { k: 1e9, n: 1e9 }, t: 1e20, list: [{ q: evil, a: evil, s: evil, w: [evil, 5], l: -1, d: 1e18 }, ...Array(300).fill({ q: 'x?', a: 'y' })] }));
    const got = (await kept(p)).sets[1]; assert.match(got.id, /^\w+$/); assert.equal(got.list.length, 100); assert.equal(got.last, null); assert.equal(got.list[0].d, undefined); assert.equal(got.t, 0);
    await p.click(`#ask-${got.id}`); await p.waitForSelector('#mine'); await p.click('#ownForm button.main'); await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => window.hit), undefined); assert.equal(await p.locator('#panel img').count(), 0);
  };
  const remind = async () => {
    const now = Date.now(), state = async (k, f) => { const p = await open({ lang: 'en', kept: k, fresh: f, sets: [set('a', 5)] }); const s = [await p.textContent('#bkState'), await p.locator('#bkState.no').count()]; if (k && f) await shot(p, 'late'); return s; };
    const [old, still, young] = await Promise.all([state(now - 12 * DAY, now - 3 * DAY), state(now - 12 * DAY, 0), state(now - 2 * DAY, now - DAY)]);
    assert.match(old[0], /12 days old/); assert.equal(old[1], 1); assert.equal(still[1], 0, 'nothing new, no reminder'); assert.equal(young[1], 0);
  };
  // No room left: the page says so, and a file that does not fit changes nothing
  const full = async () => {
    const p = await open({ lang: 'en', sets: [set('a', 5)] }), block = (on) => p.evaluate((x) => { Storage.prototype.setItem = x ? () => { throw new DOMException('full', 'QuotaExceededError'); } : window.real; }, on);
    await p.evaluate(() => { window.real = Storage.prototype.setItem; });
    await block(true); assert.match(await load(p, pack(set('b', 5))), /does not fit/); assert.equal(await p.locator('.set').count(), 1);
    await p.fill('#mat', 'One? = 1\nTwo? = 2'); await p.click('#make'); await p.click('#other'); assert.match(await p.textContent('#full-up'), /no room left/);
    await block(false); await p.selectOption('#count', '12'); await p.click('#lang-en'); assert.equal(await p.locator('#full-up').count(), 0); assert.equal((await kept(p)).sets.length, 2);
  };
  // On claude.ai the file goes through the platform; a "no" there is not a saved file
  const claude = async () => {
    const start = { lang: 'en', sets: [set('a', 5)] }, use = (mode) => `window.claude = { use: async (n) => n !== 'downloads' || '${mode}' === 'none' ? null : { save: async (r) => { window.saved = r; if ('${mode}' === 'no') throw { code: 'declined' }; return { status: 'saved' }; } } }`;
    const none = await open(start, use('none')); assert.equal(await none.locator('#backup').count(), 0);
    const yes = await open(start, use('yes')); await yes.click('#bkSave'); await yes.waitForSelector('#bkState:not(.no)'); assert.equal(JSON.parse(await yes.evaluate(() => window.saved.data)).sets.length, 1);
    const no = await open(start, use('no')); await no.click('#bkSave'); await no.waitForFunction(() => window.saved); assert.match(await no.textContent('#bkState.no'), /no saved file/);
  };
  // The panel is drawn again while the file dialog is open: the file still arrives, once
  const dialog = async () => {
    for (const again of [true, false]) {
      const p = await open({ lang: 'en', sets: [set('a', 5)] });
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('label[for=bkFile]')]);
      if (again) await p.evaluate(() => document.querySelector('#lang-de').click());
      await chooser.setFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pack(set('b', 5)))) });
      await p.waitForSelector('#bkSaid', { timeout: 5000 }); assert.match(await p.textContent('#bkSaid'), /1, .*: 0, .*: 0/); assert.equal((await kept(p)).sets.length, 2);
      const [notes] = await Promise.all([p.waitForEvent('filechooser'), p.click('label[for=file]')]);
      if (again) await p.evaluate(() => document.querySelector('#lang-en').click());
      await notes.setFiles({ name: 'n.txt', mimeType: 'text/plain', buffer: Buffer.from('My notes.') });
      await p.waitForFunction(() => document.querySelector('#mat').value, null, { timeout: 5000 }); assert.equal(await p.inputValue('#mat'), 'My notes.');
    }
  };
  // The answer of the server arrives while a button is held down: the click still counts, and the news is drawn afterwards
  const press = async () => {
    const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
    let answer; const gate = new Promise((ok) => { answer = ok; });
    await p.route(url + '**', async (r) => { if (new URL(r.request().url()).pathname === '/') return r.fulfill({ path: file, contentType: 'text/html' }); await gate; await r.fulfill({ json: { rooms: true } }); });
    await p.goto(url); const box = await p.locator('#away').boundingBox();
    await p.mouse.move(box.x + 40, box.y + 40); await p.mouse.down(); const heard = p.waitForResponse('**/api/rooms'); answer(); await heard; await p.waitForTimeout(150); await p.mouse.up();
    await p.waitForSelector('#pop[open]', { timeout: 3000 }); await p.waitForSelector('#n-race', { timeout: 3000 });
  };
  await Promise.all([press(), round(), merge(), bad(), remind(), full(), claude(), dialog()]);
  assert.deepEqual(errors, []);
  console.log('backup ok');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
