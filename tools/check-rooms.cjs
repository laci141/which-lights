// Checks the list of public rooms in real browsers against `npm start`: node tools/check-rooms.cjs [address] [folder for pictures]
// Needs Playwright (npm i -g playwright). Exits with 1 when something is wrong.
const { chromium } = require(`${require('child_process').execSync('npm root -g').toString().trim()}/playwright`);
const assert = require('node:assert/strict');
const at = process.argv[2] || 'http://localhost:8787', out = process.argv[3];

(async () => {
  const browser = await chromium.launch(), errors = [];
  const player = async (name, viewport = { width: 1280, height: 900 }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(`${at}/#race`);
    await page.fill('#me', name);
    return page;
  };
  const shot = (page, name) => out && page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', fullPage: true });
  const listed = async (code) => (await (await fetch(`${at}/api/rooms/open`)).json()).rooms.find((r) => r.code === code);
  const until = async (code, good, what) => { for (let i = 0; i < 40; i++) { if (good(await listed(code))) return; await new Promise((ok) => setTimeout(ok, 250)); } assert.fail(`${what}: ${JSON.stringify(await listed(code))}`); };

  const [host, hidden, guest] = await Promise.all([player('Host'), player('Hidden'), player('Guest', { width: 375, height: 800 })]);
  assert.equal(await host.isChecked('#pub'), false, 'private unless ticked');
  await hidden.click('#open');
  const secret = await hidden.textContent('.code');
  await host.check('#pub');
  await host.click('#open');
  const code = await host.textContent('.code');
  await until(code, (r) => r?.players === 1 && r.state === 'waiting' && r.name === 'Host', 'the public room is listed');
  assert.equal(await listed(secret), undefined, 'a private room is not');

  await guest.focus('#me');
  await guest.waitForSelector(`#in-${code}`, { timeout: 12000 });
  assert.equal(await guest.evaluate(() => document.activeElement.id + document.querySelector('#me').value), 'meGuest', 'the list does not disturb typing');
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 375);
  await shot(guest, 'rooms-phone');
  await guest.click(`#in-${code}`);
  await guest.waitForSelector('.code');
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
  assert.deepEqual(errors, []);
  console.log('rooms ok');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
