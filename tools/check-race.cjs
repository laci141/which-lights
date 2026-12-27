// Plays a whole race in real browsers against `npm start`: node tools/check-race.cjs [address] [folder for pictures]
// The race where all play at the same time; the page shows it only at /?live
// Needs Playwright (npm i -g playwright). Exits with 1 when something is wrong.
const { chromium } = require(`${require('child_process').execSync('npm root -g').toString().trim()}/playwright`);
const assert = require('node:assert/strict');
const at = process.argv[2] || 'http://localhost:8787', out = process.argv[3];
const RIGHT = { 'How many bones does': '206', 'Which is the longest': 'The thigh bone (femur)', 'Which is the smallest': 'The stapes, in the middle ear', 'How many bones are': '7', 'What are the two': 'Ulna and radius', 'How many pairs': '12', 'What do bones': 'Blood cells', 'Which bone protects': 'The kneecap (patella)' };

(async () => {
  const browser = await chromium.launch(), errors = [];
  const player = async (name, viewport, path = '/?live#race') => {
    const page = await (await browser.newContext({ viewport })).newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(at + path);
    await page.fill('#me', name);
    return page;
  };
  const shot = (page, name) => out && page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg' });
  const names = ['Lara', 'Anna', 'Bence', 'Csilla', 'Dani', 'Emma', 'Feri', '<b>Gabi'];
  const wide = { width: 1280, height: 800 }, phone = { width: 375, height: 780 };

  const host = await player(names[0], wide);
  await shot(host, 'start');
  await host.click('#open');
  const code = (await host.textContent('.code')).replace(/\D/g, '');
  assert.ok(await host.isDisabled('#go'), 'one player alone cannot start');
  const pin = await host.textContent('#pinShown');
  const others = await Promise.all(names.slice(1).map((n, i) => player(n, i === 0 ? phone : wide, `/#join=${code}`)));
  for (const [i, p] of others.entries()) {
    await p.fill('#pin', pin);
    await p.click('#join button');
    const yes = host.locator('[data-let]');
    await yes.waitFor();
    assert.equal(await p.isVisible('.code'), false, 'nobody gets in without the host');
    if (i === 1) await shot(host, 'door');
    await yes.click();
    await p.waitForSelector('.code');
  }
  const all = [host, ...others];
  await host.waitForFunction(() => document.querySelectorAll('.pl').length === 8);
  await shot(host, 'lobby');
  const ninth = await player('Ninth', wide, `/#join=${code}`);
  await ninth.fill('#pin', pin);
  await ninth.click('#join button');
  await ninth.waitForSelector('p.no:not(:empty)');
  assert.match(await ninth.textContent('p.no'), /eight/);
  const nowhere = await player('Lost', phone, '/#join=' + '1'.repeat(32));
  await nowhere.fill('#pin', pin);
  await nowhere.click('#join button');
  await nowhere.waitForSelector('p.no:not(:empty)');
  assert.match(await nowhere.textContent('p.no'), /Code 1 is wrong.*Tries left: \d/);

  await host.click('#go');
  await host.waitForSelector('#cnt');
  await host.waitForTimeout(700);
  await shot(host, 'count');
  // Player k answers the first 8 - k questions right, the rest wrong
  for (let q = 0; q < 8; q++) {
    await Promise.all(all.map((p) => p.waitForFunction((n) => document.querySelector('#secs') && document.querySelector('.note').textContent.includes(`Question ${n} `), q + 1)));
    const texts = await Promise.all(all.map((p) => p.textContent('.opts')));
    assert.equal(new Set(texts).size, 1, 'everybody sees the same options');
    if (q === 2) { await others[3].reload(); await others[3].waitForSelector('#opt0'); } // coming back in the middle
    const question = await host.textContent('#panel h2'), answer = RIGHT[Object.keys(RIGHT).find((x) => question.startsWith(x))];
    for (const [k, p] of all.entries()) {
      if (q === 1 && k === 7) continue; // one lets the time run out
      const spans = await p.$$eval('.opts span', (e) => e.map((x) => x.textContent));
      const right = spans.findIndex((x) => x === answer), good = q < 8 - k;
      assert.ok(right >= 0);
      if (k === 0) await p.keyboard.press(String((good ? right : (right + 1) % 4) + 1)); else await p.click(`#opt${good ? right : (right + 1) % 4}`);
      if (q === 4 && k === 3) { await p.waitForTimeout(500); await shot(host, 'ask'); await shot(others[0], 'ask-phone'); }
    }
    await Promise.all(all.map((p) => p.waitForSelector('.opts .yes', { timeout: 25000 })));
    if (q === 4) { await host.waitForTimeout(900); await shot(host, 'show'); await shot(others[0], 'show-phone'); }
  }
  await Promise.all(all.map((p) => p.waitForSelector('ol')));
  await host.waitForTimeout(900);
  await shot(host, 'over');
  await shot(others[0], 'over-phone');
  const lamps = await Promise.all(all.map((p) => p.$$eval('.tw', (e) => e.map((t) => t.querySelectorAll('.lamp.on').length).join())));
  for (const seen of lamps) assert.equal(seen, '8,7,6,5,4,3,2,1');
  console.log('lamps', lamps[0], '|', await host.textContent('#panel h2'), '|', await others[6].textContent('#panel h2'));
  assert.equal(await others[0].evaluate(() => document.documentElement.scrollWidth), 375);
  assert.equal(await host.$$eval('ol b b, text b', (e) => e.length), 0, 'names are text');

  await others[2].click('#leave');
  await others[2].waitForSelector('#open');
  await others[6].context().close();
  await host.waitForFunction(() => document.querySelectorAll('.off').length > 0);
  await host.click('#go');
  await host.waitForSelector('#cnt');
  assert.equal(await host.$$eval('.pl', (e) => e.length), 6, 'the next race is without those who left');
  assert.deepEqual(errors, []);
  console.log('race ok');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
