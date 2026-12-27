// Every tab, the race too, in Hungarian, English, Romanian and German, on a desktop and a phone, in a real browser.
// It fails on errors, on text wider than its place, on fixed text from another language, and on a choice that is not kept.
// Usage: node tools/check-languages.cjs [folder for pictures]
const { chromium } = require('playwright'), assert = require('assert/strict'), path = require('path');
const file = path.resolve(__dirname, '../public/index.html'), url = 'http://page.test/', shots = process.argv[2];
const TITLE = { hu: 'Melyik fény marad égve?', en: 'Which lights stay on?', ro: 'Ce lumini rămân aprinse?', de: 'Welche Lichter bleiben an?' };
const ROOMS = ['waiting', 'playing'].map((state, i) => ({ code: '1234567890'.repeat(3) + '1' + i, name: 'Ada', set: 'Bones', players: 3 + i, state }));
// A race at everybody's own time: what the server says at each stage
const people = (done) => ['Laci', 'Maci', 'Zoli', 'Anna'].map((name, look) => ({ look, name, me: !look, host: !look, state: done && look < 3 ? 'done' : ['new', 'playing', 'done', 'gone'][look], ...(done && look < 3 ? { hits: [true, look < 2], place: look + 1 } : look ? {} : { hits: [] }) }));
const race = (more, done) => ({ t: 'state', set: 'Bones', count: 2, open: true, final: false, host: true, pos: done ? 2 : 0, waiting: 2, pin: '1'.repeat(32), asking: [{ id: 'a1', name: 'Bela' }], seats: people(done), ...more });
const last = { pos: 1, pick: 0, q: 'Q?', options: ['A', 'B', 'C', 'D'], right: 1 }, review = [{ q: 'Q?', a: 'A' }, { q: 'Q2?', a: 'B' }];
const SLOW = { new: race(), ask: race({ ask: { q: 'Q?', options: ['A', 'B', 'C', 'D'] } }), done: race({ last, review }, true), final: race({ final: true, open: false, asking: [], review }, true), door: { t: 'wait', open: true } };
const TRIES = ['start', 'forget', 'recall', 'space', 'mix', 'explain', 'result'];

(async () => {
  const browser = await chromium.launch(), errors = [];
  let looked = 0;
  const run = async (lang, width) => {
    const p = await browser.newPage({ viewport: { width, height: width > 600 ? 800 : 740 }, reducedMotion: 'reduce' });
    p.on('pageerror', (e) => errors.push(`${lang} ${width}: ${e}`));
    // The page as it is on the site, so that the race is there too
    let stage = 'new';
    await p.route(url + '**', (r) => r.request().url().endsWith('/api/slow') ? r.fulfill({ json: SLOW[stage] }) : new URL(r.request().url()).pathname === '/' ? r.fulfill({ path: file, contentType: 'text/html' }) : r.fulfill({ json: { rooms: r.request().url().endsWith('/open') ? ROOMS : true } }));
    await p.goto(url);
    assert.equal(await p.locator('#langs button').count(), 4);
    await p.click(`#lang-${lang}`);
    const look = async (where) => {
      looked++;
      const found = await p.evaluate(() => {
        const bad = [], seen = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
        if (document.documentElement.scrollWidth > innerWidth) bad.push('page is wider than the screen');
        for (const e of document.querySelectorAll('button,h1,h2,h3,p,label,.card,.tag,small')) if (seen(e) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') bad.push('too wide: ' + e.textContent.trim().slice(0, 40));
        const nav = document.querySelector('#nav');
        if (innerWidth > 1000 && nav.scrollWidth > nav.clientWidth + 1) bad.push('the tabs do not fit');
        const pic = document.querySelector('#stage').getBoundingClientRect();
        for (const e of document.querySelectorAll('#stage text')) { const b = e.getBoundingClientRect(); if (b.width && e.textContent && (b.left < pic.left - 1 || b.right > pic.right + 1)) bad.push('outside the picture: ' + e.textContent); }
        const names = [...document.querySelectorAll('#stage text[id$=t]')].filter((e) => e.textContent && seen(e)).map((e) => e.getBoundingClientRect());
        if (names.length === 2 && names[0].width && names[1].width && names[0].right > names[1].left) bad.push('the names of the towers touch');
        return bad;
      });
      assert.deepEqual(found, [], `${lang} ${width} ${where}`);
      if (shots) await p.screenshot({ path: `${shots}/${lang}-${width}-${where}.png`, fullPage: where === 'facts' });
    };
    assert.deepEqual(await p.evaluate(() => [document.title, document.querySelector('#title').textContent, document.documentElement.lang]), [TITLE[lang], TITLE[lang], lang]);
    assert.equal(await p.locator('#langs [aria-pressed=true]').getAttribute('data-lang'), lang);
    await look('own');
    await p.fill('#mat', TITLE[lang]); await p.click('#make'); await p.click('#chat-other'); await p.waitForSelector('#reply'); await look('chats');
    await p.click('#away'); for (const n of [1, 2, 3, 4]) { await p.click(`#wiz${n}`); await look('away-' + n); } await p.click('#popX');
    await p.click('#sample'); await look('question'); // the bone quiz
    await p.click('#other'); await p.waitForSelector('#bkSave'); await look('backup');
    for (const s of ['race', 'film', 'facts']) { await p.click(`#n-${s}`); if (s === 'race') await p.waitForSelector('#join'); await look(s); }
    await p.goto(url + '?live#race'); await p.waitForSelector('#rooms .set'); await look('live'); await p.goto(url);
    await p.evaluate(() => localStorage.setItem('lights-races', JSON.stringify([{ code: '9' + '0'.repeat(31), key: 'k'.repeat(20), set: 'Bones', host: true }])));
    for (stage of Object.keys(SLOW)) { // each time as if the page were opened again
      await p.reload(); await p.click('#n-race'); await p.waitForFunction(() => document.querySelector('#races .note') && !document.querySelector('#races .note').textContent.startsWith('…')); await look('slow-list-' + stage);
      await p.click('[data-slow]'); await p.waitForSelector('#slBack'); await look('slow-' + stage);
    }
    await p.evaluate(() => localStorage.removeItem('lights-races')); await p.reload();
    await p.click('#n-film');
    for (let i = 0; i < 7; i++) { await p.click(`#ch${i}`); await look(`film-${i + 1}`); }
    await p.click('#n-try');
    for (const s of TRIES) { await p.click(`#n-${s}`); await look(s); }
    await p.reload(); assert.equal(await p.evaluate(() => document.documentElement.lang), lang, 'the choice is kept');
    await p.close();
  };
  await Promise.all(Object.keys(TITLE).flatMap((lang) => [1640, 1280, 360].map((w) => run(lang, w))));
  assert.deepEqual(errors, []);
  console.log(`languages ok: ${looked} views`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
