// Checks the list of public rooms in real browsers against `npm start`: node tools/check-rooms.cjs [address] [folder for pictures]
// The race where all play at the same time; the page shows it only at /?live
// Needs Playwright (npm i -g playwright). Exits with 1 when something is wrong.
const { chromium } = require(`${require('child_process').execSync('npm root -g').toString().trim()}/playwright`);
const assert = require('node:assert/strict');
const at = process.argv[2] || 'http://localhost:8787', out = process.argv[3];

(async () => {
  const browser = await chromium.launch(), errors = [];
  const player = async (name, viewport = { width: 1280, height: 900 }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(`${at}/?live#race`);
    await page.fill('#me', name);
    return page;
  };
  const shot = (page, name) => out && page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', fullPage: true });
  const listed = async (code) => (await (await fetch(`${at}/api/rooms/open`)).json()).rooms.find((r) => r.code === code);
  const until = async (code, good, what) => { for (let i = 0; i < 40; i++) { if (good(await listed(code))) return; await new Promise((ok) => setTimeout(ok, 250)); } assert.fail(`${what}: ${JSON.stringify(await listed(code))}`); };

  const [host, hidden, guest] = await Promise.all([player('Host'), player('Hidden'), player('Guest', { width: 375, height: 800 })]);
  assert.equal(await host.isChecked('#pub'), false, 'private unless ticked');
  await hidden.click('#open');
  const secret = (await hidden.textContent('.code')).replace(/\D/g, '');
  await host.check('#pub');
  await host.click('#open');
  const code = (await host.textContent('.code')).replace(/\D/g, '');
  await until(code, (r) => r?.players === 1 && r.state === 'waiting' && r.name === 'Host', 'the public room is listed');
  assert.equal(await listed(secret), undefined, 'a private room is not');

  await guest.focus('#me');
  await guest.waitForSelector(`#in-${code}`, { timeout: 12000 });
  assert.equal(await guest.evaluate(() => document.activeElement.id + document.querySelector('#me').value), 'meGuest', 'the list does not disturb typing');
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 375);
  await shot(guest, 'rooms-phone');
  await guest.click(`#in-${code}`);
  await host.locator('[data-refuse]').click();
  await guest.waitForSelector('p.no:not(:empty)');
  assert.match(await guest.textContent('p.no'), /did not let you in/);
  await guest.waitForSelector(`#in-${code}`, { timeout: 12000 });
  await guest.click(`#in-${code}`);
  await host.locator('[data-let]').waitFor();
  assert.match(await guest.textContent('#panel'), /has to let you in/);
  assert.equal((await listed(code)).players, 1, 'somebody at the door is not a player');
  await guest.reload(); // comes back to the door, once
  await host.waitForTimeout(800);
  assert.equal(await host.locator('[data-let]').count(), 1);
  await shot(host, 'door-host');
  // The bar with "Let in" is on the screen wherever the host is: scrolled to the end, on a small screen, on another tab, in full screen
  const seen = async (where) => {
    await host.waitForTimeout(150);
    const [top, hit, free] = await host.evaluate(() => {
      const on = (e) => { const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2; return y > 0 && y < innerHeight && e.contains(document.elementFromPoint(x, y)); };
      scrollTo(0, 0); const top = on(document.querySelector('[data-let]')), leave = document.querySelector('#leave'); leave?.scrollIntoView({ block: 'nearest' }); scrollTo(0, document.body.scrollHeight);
      return [top, on(document.querySelector('[data-let]')), !leave || on(leave)];
    });
    assert.ok(top && hit, `Let in is visible: ${where}`); assert.ok(free, `the bar does not cover Leave: ${where}`);
  };
  await seen('start'); await host.setViewportSize({ width: 375, height: 700 }); await seen('phone'); await shot(host, 'door-phone');
  assert.equal(await host.evaluate(() => document.documentElement.scrollWidth), 375);
  await host.setViewportSize({ width: 1280, height: 900 }); await host.click('#full'); await seen('full screen'); await host.click('#full');
  await host.click('#n-own'); await seen('another tab'); await host.click('#n-race');
  await host.locator('[data-let]').click();
  await guest.waitForSelector('.code');
  await host.waitForSelector('#knock', { state: 'hidden', timeout: 3000 }); // the bar goes away assert.equal(await guest.isVisible('#knock'), false);
  assert.equal(await guest.locator('[data-kick]').count(), 0, 'only the host may remove players');
  assert.equal(await guest.isVisible('#pub'), false, 'only the host decides');
  await until(code, (r) => r?.players === 2, 'two players');
  await shot(host, 'rooms-host');

  await host.uncheck('#pub');
  await until(code, (r) => !r, 'made private');
  assert.equal(await guest.isVisible('.code'), true, 'nobody is thrown out');
  await host.check('#pub');
  await until(code, (r) => r?.players === 2, 'public again');
  await host.click('#go');
  await until(code, (r) => r?.state === 'playing', 'racing');
  await guest.context().close();
  await until(code, (r) => r?.players === 1, 'one left');
  await host.click('#leave', { timeout: 8000 });
  await until(code, (r) => !r, 'empty rooms leave the list');
  const two = await player('Two'), says = (what) => two.waitForFunction((w) => new RegExp(w).test(document.querySelector('p.no')?.textContent), what);
  const join = async (code2) => { await two.fill('#pin', code2); await two.click('#join button'); };
  const second = async () => (await hidden.textContent('#pinShown')).replace(/\D/g, ''), pin = await second();
  assert.match(pin, /^\d{32}$/); assert.match(secret, /^\d{32}$/); assert.notEqual(pin, secret);
  await two.fill('#code', `${at}/#join=${secret}`); // the whole link works in the field too
  await join(pin.slice(1)); await says('code 2 has 31.*did not cost');
  await join(secret); await says('same code');
  await join('0'.repeat(32)); await says('Code 2 is wrong.*Tries left: \\d');
  await join(pin);
  await hidden.locator('[data-let]').click(); await two.waitForSelector('.code');
  assert.equal(await two.isVisible('#pinShown'), false, 'only the host sees code 2');
  await hidden.locator('[data-kick]').click(); await hidden.locator('[data-kick]').click(); // the second click confirms
  await says('removed you');
  await hidden.waitForFunction((old) => document.querySelector('#pinShown').textContent.replace(/\D/g, '') !== old, pin); // a removed player does not know the new one
  // Last, and only on this computer, because it closes the door for four hours: guessing
  if (/localhost|127\.0\.0\.1/.test(at)) {
    await join(pin); await says('Code 2 is wrong.*Tries left: 1');
    await join(pin); await says('wait 4 hours');
    await join(await second()); await says('wait 4 hours'); // now even the right one is too late
    await hidden.reload(); await hidden.waitForSelector('#pinShown'); // who is inside may come back
  }
  await hidden.click('#leave');
  assert.deepEqual(errors, []);
  console.log('rooms ok');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
