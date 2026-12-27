// Checks the page without a server in a real browser: node tools/check-page.cjs [folder for pictures]
// Needs Playwright (npm i -g playwright). Exits with 1 when something is wrong.
const { chromium } = require(`${require('child_process').execSync('npm root -g').toString().trim()}/playwright`);
const assert = require('node:assert/strict');
const at = `file://${require('node:path').resolve(__dirname, '../public/index.html')}`, out = process.argv[2];

(async () => {
  const browser = await chromium.launch(), errors = [];
  const open = async (hash, options = {}) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 760 }, ...options })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(at + hash);
    return page;
  };
  const shot = (page, name) => out && page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg' });
  const num = (page) => page.evaluate(() => [document.querySelector('#Ln').textContent, document.querySelector('#Rn').textContent].join());

  const film = async () => {
    const p = await open('#film'), time = async () => Number(await p.inputValue('#ft'));
    await p.waitForTimeout(500);
    assert.equal(await time(), 0, 'nothing starts by itself');
    await shot(p, 'film-0');
    await p.click('#stage'); await p.waitForTimeout(900);
    assert.ok(await time() > 0.3, 'a click on the picture plays');
    await p.click('#stage'); const stop = await time(); await p.waitForTimeout(300);
    assert.equal(await time(), stop, 'and pauses');
    await p.focus('#ft'); await p.keyboard.press('Home'); await p.keyboard.press('ArrowRight');
    assert.equal(await time(), 5);
    assert.equal(await p.getAttribute('#ft', 'aria-valuetext'), '5 of 60 seconds, Two students, one text');
    await p.keyboard.press('Space'); await p.waitForTimeout(400); await p.keyboard.press('Space');
    assert.ok(await time() > 5, 'Space plays');
    await p.focus('#play'); await p.keyboard.press('Space'); await p.waitForTimeout(400);
    assert.equal(await p.textContent('#play'), 'Pause', 'Space on the button counts once');
    await p.keyboard.press('Space');
    // The text may name a number only while the counters show it
    for (const [at, numbers, named] of [[12, null, /83%/], [14, '83%,71%', /83% to 71%/], [17.2, null, /40%/], [24.5, '40%,61%', /40%.*61%/], [38, '89%,60%', /60%.*89%/], [41.6, null, /20%/], [43, '20%,63%', /63% against 20%/], [60, '40%,61%', /61%.*40%/]]) {
      await p.fill('#ft', String(at)); const text = await p.textContent('#filmP');
      if (numbers) { assert.equal(await num(p), numbers, `at ${at}`); assert.match(text, named); } else assert.doesNotMatch(text, named);
    }
    await shot(p, 'film-60');
    await p.click('[data-cut="5"]'); assert.equal(await time(), 46); await p.waitForTimeout(300); await shot(p, 'film-46');
    await p.selectOption('#speed', '2'); await p.click('#restart'); await p.waitForTimeout(1000);
    assert.ok(await time() > 1.3, 'twice as fast'); await p.click('#play');
    // A scene without a number has a small plate, not an empty box; the name of the picture says what can be seen
    const plate = () => p.evaluate(() => [document.querySelector('#Ln').textContent, +document.querySelector('#Ls rect').getAttribute('height')]);
    const named = () => p.textContent('#stageText');
    await p.fill('#ft', '50'); const [none, low] = await plate(); assert.equal(none, ''); assert.ok(low < 60); assert.doesNotMatch(await named(), /%/);
    await p.fill('#ft', '25'); assert.deepEqual(await plate(), ['40%', 112]); assert.match(await named(), /Then a week passes.*40%.*61%/);
    // Dragging winds the film and leaves it paused; a click without moving still plays
    { const b = await p.locator('#stage').boundingBox(), y = b.y + b.height / 2; await p.mouse.move(b.x + 100, y); await p.mouse.down(); await p.mouse.move(b.x + 100 + b.width / 4, y, { steps: 6 }); await p.mouse.up();
      assert.ok(Math.abs(await time() - 40) < .5, 'a quarter of the width is 15 seconds'); const at = await time(); await p.waitForTimeout(300); assert.equal(await time(), at, 'still paused');
      await p.mouse.click(b.x + 100, y); await p.waitForTimeout(400); assert.ok(await time() > at, 'a click plays');
      await p.mouse.move(b.x + 300, y); await p.mouse.down(); await p.mouse.move(b.x + 200, y, { steps: 4 }); await p.mouse.up(); assert.equal(await p.textContent('#play'), 'Pause', 'it plays on after winding'); await p.click('#play'); }
    await p.click('#script summary'); assert.equal(await p.locator('#script li').count(), 7);
    // Dragging over the picture selects nothing
    const box = await p.locator('#stage').boundingBox();
    await p.mouse.move(box.x + 60, box.y + box.height - 60); await p.mouse.down(); await p.mouse.move(box.x + 500, box.y + box.height - 50, { steps: 5 }); await p.mouse.up();
    assert.equal(await p.evaluate(() => String(getSelection())), '');
    assert.equal(await p.textContent('#zip'), ''); assert.equal(await p.textContent('#days'), '', 'labels of other scenes are gone');
    await p.fill('#ft', '3.4'); await p.click('#lang-hu');
    assert.equal(await p.inputValue('#ft'), '3.4'); assert.equal(await p.getAttribute('#ft', 'aria-valuetext'), '3,4 másodperc a 60-ból, Két diák, egy szöveg');
    assert.deepEqual(await p.evaluate(() => [document.title, document.documentElement.lang]), ['Melyik fény marad égve?', 'hu']);
    await shot(p, 'film-hu');
  };

  const full = async () => {
    for (const refuse of [false, true]) {
      const p = await open('#film');
      if (refuse) await p.evaluate(() => { Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('no')); });
      const before = (await p.locator('#stage').boundingBox()).width;
      await p.click('#full'); await p.waitForTimeout(400);
      assert.equal(await p.textContent('#full'), 'Exit full screen'); assert.ok(await p.isVisible('#full'));
      assert.ok((await p.locator('#stage').boundingBox()).width > before + 40, 'the picture grows');
      await shot(p, `full-${refuse}`);
      if (refuse) await p.keyboard.press('Escape'); else await p.click('#full');
      await p.waitForTimeout(400);
      assert.equal(await p.textContent('#full'), 'Full screen'); assert.ok(await p.isVisible('#nav'));
    }
  };

  const tries = async () => {
    const p = await open('#space');
    await p.click('#clear'); for (let i = 0; i < 5; i++) await p.click('#d0');
    assert.match(await p.textContent('#d0'), /4 sessions/); assert.match(await p.textContent('#panel'), /plan is full/);
    await shot(p, 'plan');
    await p.click('#clear'); assert.match(await p.textContent('#panel'), /Place 4 more/);
    await p.click('#n-mix'); await p.click('#mix0'); await p.waitForTimeout(900); await p.click('#mix1');
    for (let i = 0; i < 6; i++) { // number and windows are the same at every moment
      const [n, lit] = await p.evaluate(() => [parseInt(document.querySelector('#Ln').textContent), document.querySelectorAll('#Lw .w.on').length]);
      assert.equal(n, lit); await p.waitForTimeout(90);
    }
    await p.waitForTimeout(500); assert.equal(await num(p), '20%,63%');
    const named = () => p.textContent('#stageText');
    assert.match(await named(), /20%.*63%/); await p.click('#n-explain'); assert.equal(await num(p), ',', 'nothing hidden is left');
    await p.click('#n-forget'); await p.fill('#time', '6'); assert.match(await named(), /21%.*4%/); await p.click('#n-recall'); await p.click('#recall1'); assert.match(await named(), /40%.*61%/); assert.doesNotMatch(await named(), /83/);
    await p.click('#n-space'); assert.doesNotMatch(await named(), /%|undefined/); assert.match(await named(), /4/);
    await p.click('#n-start'); await p.click('#learn'); await p.click('#hold');
    const card = await p.textContent('.card'); await p.waitForTimeout(3400);
    assert.equal(await p.textContent('.card'), card, 'the word pairs wait');
    await p.click('#nextW'); assert.notEqual(await p.textContent('.card'), card); await p.click('#prevW'); assert.equal(await p.textContent('.card'), card);
    await shot(p, 'words');
    // Leaving in the middle keeps the place, and nothing moves on by itself
    await p.click('#nextW'); const left = await p.textContent('.card'); await p.click('#n-result'); assert.match(await p.textContent('#panel'), /Your place is kept/); await p.click('#goOn');
    assert.equal(await p.textContent('.card'), left); assert.equal(await p.textContent('#hold'), 'Continue'); await p.click('#n-film'); await p.click('#n-try'); assert.equal(await p.textContent('.card'), left);
  };

  const small = async () => {
    const p = await open('', { viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' });
    for (const lang of ['en', 'hu', 'ro', 'de']) {
      await p.click(`#lang-${lang}`);
      for (const s of ['own', 'film', 'try', 'facts']) { await p.click(`#n-${s}`); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360, s); if (lang === 'hu' && s === 'film') await shot(p, 'phone'); }
    }
  };

  await Promise.all([film(), full(), tries(), small()]);
  assert.deepEqual(errors, []);
  console.log('page ok');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
