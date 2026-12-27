// Checks long and scanned files in a real browser against `npm start`: node tools/check-files.cjs [address] [folder for pictures]
// Needs Playwright (npm i -g playwright) and internet for the reading libraries. Exits with 1 when something is wrong.
const { chromium } = require(`${require('child_process').execSync('npm root -g').toString().trim()}/playwright`);
const assert = require('node:assert/strict');
const at = process.argv[2] || 'http://localhost:8787', out = process.argv[3];
const words = 'The heart pumps blood through the body and every cell receives oxygen from it. ';
const chapter = (n, times) => `Chapter ${n} begins here. ${words.repeat(times)}`;

(async () => {
  const browser = await chromium.launch(), errors = [];
  const open = async (init) => {
    const page = await (await browser.newContext({ viewport: { width: 375, height: 800 }, locale: 'en-GB' })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    if (init) await page.addInitScript(init);
    await page.goto(at);
    await page.waitForSelector('#mat');
    return page;
  };
  const shot = (page, name) => out && page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', fullPage: true });
  const add = async (page, name, mimeType, buffer) => { await page.setInputFiles('#file', { name, mimeType, buffer }); await page.waitForSelector('#file:not([disabled])', { state: 'attached', timeout: 40000 }); };
  const take = async (page, from, to) => {
    if (from !== undefined) { await page.selectOption('#from', String(from)); await page.selectOption('#to', String(to)); }
    await page.click('#take');
    await page.waitForSelector('#take:not([disabled])', { timeout: 60000 });
    return page.inputValue('#mat');
  };
  const zip = async (page, files) => {
    if (!await page.evaluate(() => !!window.JSZip)) await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js' });
    return Buffer.from(await page.evaluate((f) => { const z = new JSZip(); for (const [k, v] of Object.entries(f)) z.file(k, v); return z.generateAsync({ type: 'base64' }); }, files), 'base64');
  };
  const printed = async (html) => { const p = await browser.newPage(); await p.setContent(html); const b = await p.pdf({ format: 'A5' }); await p.close(); return b; };
  const page = (n) => `<div style="break-after:page;font:16px/1.5 Arial;color:#111">Page number ${n} tells about the heart.<br>${words.repeat(3)}</div>`;

  const epub = async () => {
    const p = await open();
    const files = (locked) => ({
      'META-INF/container.xml': '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
      'OPS/book.opf': `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Heart book</dc:title></metadata><manifest>${[2, 1, 3].map((n) => `<item id="c${n}" href="text/ch%20${n}.xhtml"/>`).join('')}</manifest><spine>${[1, 2, 3].map((n) => `<itemref idref="c${n}"/>`).join('')}</spine></package>`,
      ...Object.fromEntries([1, 2, 3].map((n) => [`OPS/text/ch ${n}.xhtml`, `<html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body><h1>Title ${n}</h1><p>${chapter(n, 300)}</p>${n === 2 ? '<p>a&nbsp;b</p>' : ''}<script>window.bad = 1</script></body></html>`])),
      ...(locked ? { 'META-INF/encryption.xml': '<encryption xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:CipherReference URI="OPS/text/ch%201.xhtml"/></encryption>' } : {}),
    });
    await add(p, 'book.epub', 'application/epub+zip', await zip(p, files(true)));
    assert.match(await p.textContent('#msg'), /copy protection/);
    await add(p, 'book.epub', 'application/epub+zip', await zip(p, files()));
    assert.deepEqual(await p.$$eval('#from option', (e) => e.map((o) => o.textContent)), ['1. Title 1', '2. Title 2', '3. Title 3']);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375);
    const two = await take(p, 1, 1);
    assert.ok(two.includes('Chapter 2 begins') && !two.includes('Chapter 3') && !two.includes('bad'), 'only the second chapter');
    assert.equal(await p.inputValue('#from'), '2', 'the next chapter is offered');
    await p.click('#shut'); assert.equal(await p.isVisible('#take'), false);
  };

  const word = async () => {
    const p = await open(), para = (text, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;
    const file = await zip(p, {
      '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/_rels/document.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      'word/styles.xml': '<?xml version="1.0"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>',
      'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${[1, 2, 3, 4].map((n) => para(`Topic ${n}`, 'Heading1') + para(chapter(n, 240))).join('')}</w:body></w:document>`,
    });
    await add(p, 'long.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', file);
    assert.deepEqual(await p.$$eval('#from option', (e) => e.map((o) => o.textContent)), ['1. Topic 1', '2. Topic 2', '3. Topic 3', '4. Topic 4']);
    const all = await take(p);
    assert.ok(all.includes('Chapter 3 begins') && !all.includes('Chapter 4') && all.length <= 60000, 'as many as fit');
    await add(p, 'long.txt', 'text/plain', Buffer.from(words.repeat(1500)));
    assert.ok(await p.$$eval('#from option', (e) => e.length) > 10, 'a long text without headings is cut into pieces');
    assert.ok((await take(p)).length > 40000);
  };

  const pdf = async () => {
    const p = await open(), long = await printed([...Array(200)].map((_, i) => page(i + 1).replace('</div>', words.repeat(4) + '</div>')).join(''));
    await add(p, 'long.pdf', 'application/pdf', long);
    assert.equal(await p.$$eval('#from option', (e) => e.length), 200);
    const text = await take(p, 149, 150);
    assert.ok(text.includes('Page number 150') && text.includes('Page number 151') && !text.includes('Page number 152'));
    await add(p, 'short.pdf', 'application/pdf', await printed(page(1)));
    assert.match(await p.inputValue('#mat'), /Page number 1 tells/, 'a short one goes in directly');
  };

  // Pages that are only pictures: read on the device here, looked at by Claude on claude.ai
  const photo = async (n) => { const p = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 }); await p.setContent(page(n)); const b = await p.screenshot({ type: 'jpeg' }); await p.close(); return b; };
  const pictures = async () => {
    const shots = await Promise.all([1, 2, 3].map(photo));
    const scan = await printed(shots.map((b) => `<img style="width:100%;break-after:page;display:block" src="data:image/jpeg;base64,${b.toString('base64')}">`).join(''));
    const site = async () => {
      const p = await open();
      await add(p, 'scan.pdf', 'application/pdf', scan);
      const text = await take(p, 1, 2);
      assert.ok(/Page number 2 tells about the heart/.test(text) && /Page number 3/.test(text) && !/Page number 1/.test(text), text.slice(0, 200));
      await shot(p, 'scan-phone');
      await p.click('#shut'); await p.fill('#mat', '');
      await add(p, 'photo.jpg', 'image/jpeg', shots[0]);
      assert.match(await p.inputValue('#mat'), /Page number 1 tells about the heart/);
    };
    const claude = async () => {
      const p = await open(() => { const f = () => {}; f.limits = async () => ({ images: { maxCount: 2 } }); f.json = async (_, o) => { window.sent = o.images?.map((i) => i.type); return [{ q: 'Q', a: 'A', w: ['x', 'y', 'z'] }]; }; window.claude = { use: async () => f }; });
      await add(p, 'scan.pdf', 'application/pdf', scan);
      await take(p);
      await p.click('#make'); await p.waitForSelector('#mine');
      assert.deepEqual(await p.evaluate(() => window.sent), ['image/jpeg', 'image/jpeg']);
    };
    await Promise.all([site(), claude()]);
  };

  // "Make my questions" always leads to questions, with any chat and without one
  const questions = async () => {
    const p = await open(), facts = 'The human heart beats about 70 times in one minute when a person is resting. Oxygen travels from the lungs to every tissue inside the red blood cells. The largest artery of the body is called the aorta by every anatomist. Capillaries are so narrow that blood cells pass through them one after another. ';
    await p.click('#make'); assert.match(await p.textContent('#msg'), /Add some material/);
    await p.fill('#mat', facts + 'E = mc2 is only one formula. ' + facts);
    await p.click('#make'); await p.waitForSelector('#how');
    await shot(p, 'how-phone');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375);
    await p.evaluate(() => { navigator.clipboard.writeText = async (x) => { window.copied = x; }; window.open = (u) => { window.opened = u; }; });
    for (const [name, address] of [['ChatGPT', 'https://chatgpt.com/'], ['Gemini', 'https://gemini.google.com/app'], ['Claude', 'https://claude.ai/new'], ['other', null]]) {
      await p.evaluate(() => { window.opened = window.copied = null; });
      await p.click(`#chat-${name}`); await p.waitForFunction(() => window.copied); await p.waitForSelector('#reply');
      assert.deepEqual(await p.evaluate(() => [window.opened, window.copied.includes('red blood cells'), /question\? = right answer \|/.test(window.copied)]), [address, true, true], name);
      assert.equal(await p.locator('#chats [aria-pressed=true]').getAttribute('id'), `chat-${name}`);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375);
      if (name === 'ChatGPT') await shot(p, 'how-chat');
    }
    await p.fill('#reply', 'Sorry, I cannot.'); await p.click('#useReply'); assert.match(await p.textContent('#how .no'), /whole reply/);
    await p.fill('#reply', 'Here they are:\n1. **Largest artery?** = Aorta | Vein | Lung | Liver\n2. Beats a minute? = 70 | 20 | 200 | 500'); await p.click('#useReply');
    assert.equal(await p.textContent('#panel h2'), 'Largest artery?');
    // The ways in which chats really reply: a code block, escaped signs, bold, an equals sign inside an answer
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage)[0])).sets[0].list.map((c) => [c.q, c.a, ...(c.w || [])]));
    const want = [['Which formula is it?', 'E = mc2', 'F = ma', 'U = RI', 'a = b'], ['Largest artery?', 'Aorta', 'Vein', 'Lung', 'Liver']];
    for (const reply of [
      'Sure!\n```text\nWhich formula is it? = E = mc2 | F = ma | U = RI | a = b\nLargest artery? = Aorta | Vein | Lung | Liver\n```',
      '**Which formula is it?** \\= E = mc2 \\| F = ma \\| U = RI \\| a = b\r\n\r\n**Largest artery?** \\= Aorta \\| Vein \\| Lung \\| Liver',
    ]) {
      await p.click('#n-own'); await p.fill('#mat', facts); await p.click('#make'); await p.click('#chat-Gemini'); await p.fill('#reply', reply); await p.click('#useReply');
      await p.waitForSelector('#mine'); assert.deepEqual(await saved(), want);
    }
    // Where copying is not allowed, the request is there to copy by hand
    await p.evaluate(() => { navigator.clipboard.writeText = async () => { throw 0; }; window.opened = null; });
    await p.click('#n-own'); await p.fill('#mat', facts); await p.click('#make'); await p.click('#chat-ChatGPT'); await p.waitForSelector('#byHand');
    assert.match(await p.inputValue('#byHand'), /red blood cells/); assert.equal(await p.evaluate(() => window.opened), null);
    await p.click('#n-own'); await p.fill('#mat', facts); await p.click('#make'); await p.click('#gaps');
    assert.match(await p.textContent('#panel h2'), /_____/);
    await p.click('#n-own'); await p.fill('#mat', 'Too short'); await p.click('#make'); await p.click('#gaps'); assert.match(await p.textContent('#msg'), /too short/);
  };

  // Up to 100 questions: from a chat in two answers, and from Claude in portions
  const many = async () => {
    const row = (n) => `What is fact number ${n}? = Answer ${n} | x${n} | y${n} | z${n}`, rows = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => row(from + i)).join('\n');
    const size = (p) => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage)[0])).sets[0].list.length);
    const chat = async () => {
      const p = await open();
      assert.deepEqual(await p.locator('#count option').allTextContents(), ['5', '8', '12', '20', '35', '50', '75', '100']);
      await p.selectOption('#count', '100'); await p.reload(); await p.waitForSelector('#mat'); assert.equal(await p.inputValue('#count'), '100', 'the number is kept');
      await p.evaluate(() => { navigator.clipboard.writeText = async (x) => { window.copied = x; }; window.open = () => {}; });
      await p.fill('#mat', words.repeat(5)); await p.click('#make'); await p.click('#chat-ChatGPT'); await p.waitForSelector('#reply');
      assert.match(await p.evaluate(() => window.copied), /^Write 100 short[^]*all 100 lines/);
      const paste = (text) => p.evaluate((x) => { const box = document.querySelector('#reply'); box.focus(); box.dispatchEvent(new ClipboardEvent('paste', { bubbles: true })); document.execCommand('insertText', false, x); }, text);
      await paste(rows(1, 60)); assert.match(await p.textContent('#part'), /^60 of 100/); await shot(p, 'part');
      await paste(rows(55, 100)); await p.waitForSelector('#mine'); assert.equal(await size(p), 100);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375); // Windows, not stripes: each about as high as wide, and none on another
      const shape = await p.evaluate(() => [0, 1, 10].map((i) => { const b = document.querySelector(`#Rb${i} rect`).getBBox(); return [b.x, b.y, b.width, b.height]; }));
      assert.ok(shape[0][3] > shape[0][2] * .6 && shape[1][0] > shape[0][0] + shape[0][2] && shape[2][1] > shape[0][1] + shape[0][3], JSON.stringify(shape));
      await shot(p, 'hundred');
      await p.click('#n-own'); await p.fill('#mat', rows(1, 50)); await p.click('#make'); await p.waitForSelector('#mine'); assert.equal(await size(p), 50);
    };
    const claude = async (stop, want, calls) => {
      const p = await open((`(${(at) => { let n = 0; window.calls = []; const f = () => {}; f.limits = async () => ({}); f.json = async (text) => { const want = +text.match(/^Write (\d+)/)[1]; window.calls.push([want, /exist already/.test(text)]); if (n >= at) throw { code: 'rate_limited' }; return Array.from({ length: want }, () => ({ q: `Q${++n}?`, a: 'A' + n, w: ['x', 'y', 'z'] })); }; window.claude = { use: async () => f }; }})(${stop})`));
      await p.selectOption('#count', '75'); await p.fill('#mat', words); await p.click('#make'); await p.waitForSelector('#mine');
      assert.equal(await size(p), want); assert.deepEqual(await p.evaluate(() => window.calls), calls);
    };
    await Promise.all([chat(), claude(999, 75, [[25, false], [25, true], [25, true]]), claude(50, 50, [[25, false], [25, true], [25, true]])]); // what was ready before the limit is kept
  };

  // Nothing is uploaded here: the document is with the other AI, and its title and pages come back with the questions
  const away = async (claude) => {
    const p = await open(claude ? () => { const f = () => {}; f.limits = async () => ({}); window.claude = { use: async (n) => (n === 'sample' ? f : null) }; } : undefined);
    const name = () => p.evaluate(() => JSON.parse(localStorage.getItem('lights-memory-v1')).sets[0]);
    await p.evaluate(() => { navigator.clipboard.writeText = async (x) => { window.copied = x; }; window.open = (u) => { window.opened = u; }; });
    await p.click('#away'); await p.waitForSelector('#pop[open]'); assert.equal(await p.locator('#wiz1[aria-current]').count(), 1);
    await p.selectOption('#count2', '100'); await p.fill('#only', 'pages 20 to "60"'); await p.click('#chat-Gemini'); await p.waitForSelector('#wiz2[aria-current]'); // on to "attach your document"
    const text = await p.evaluate(() => window.copied);
    assert.match(text, /^Write 100 short-answer questions from the document that I attach to this chat, only from this part of it: "pages 20 to \\"60\\""/); assert.match(text, /title: title of the document \| number of pages/); assert.doesNotMatch(text, /<material>/);
    assert.equal(await p.evaluate(() => window.opened), 'https://gemini.google.com/app'); assert.match(await p.textContent('#pop'), /Give your document to the AI/); assert.equal(await p.getAttribute('#pop a.pick', 'href'), 'https://gemini.google.com/app');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375); await p.click('#wizNext'); await p.click('#wizNext'); await p.waitForSelector('#reply'); await p.fill('#reply', 'Sorry.'); await p.click('#useReply'); assert.match(await p.textContent('#pop .no'), /whole reply/);
    for (const [head, want] of [['title: Human bones | 120', 'Human bones · 120 pages'], ['**Cím:** <b>Csontok</b> \\| 1 oldal', '<b>Csontok</b> · 1 page'], ['Title: Bones | unknown', 'Bones'], ['title: Bones', 'Bones'], ['Here you are:', null]]) {
      if (!await p.locator('#reply').count()) { await p.click('#n-own'); await p.click('#away'); await p.click('#chat-other'); await p.click('#wiz4'); await p.waitForSelector('#reply'); }
      await p.fill('#reply', `\`\`\`\n${head}\nOne? = 1 | 2 | 3 | 4\nTwo? = 2 | 3 | 4 | 5\n\`\`\``); await p.click('#useReply'); await p.waitForSelector('#mine');
      const o = await name(); if (want) assert.equal(o.name, want); else assert.doesNotMatch(o.name, /Here/); assert.equal(o.list.length, 2);
    }
    assert.equal(await p.locator('#pop[open]').count(), 0, 'the quiz closes the window');
    await p.click('#n-own'); await p.click('#away'); assert.equal(await p.inputValue('#only'), ''); await p.keyboard.press('Escape'); await p.waitForSelector('#pop', { state: 'hidden' }); assert.equal(await p.evaluate(() => document.activeElement.id), 'away');
    // All four pictures one after the other, only after a click, and any other click stops it
    await p.click('#away'); await p.waitForTimeout(4600); assert.equal(await p.locator('#wiz1[aria-current]').count(), 1, 'nothing starts by itself');
    await p.setViewportSize({ width: 375, height: 560 }); await p.click('#tourB'); assert.equal(await p.evaluate(() => document.querySelector('#pop').scrollTop), 0, 'the picture is on the screen'); await p.waitForSelector('#wiz2[aria-current]', { timeout: 6000 }); await p.waitForSelector('#wiz3[aria-current]', { timeout: 6000 }); await p.click('#wiz2'); await p.waitForTimeout(4600); assert.equal(await p.locator('#wiz2[aria-current]').count(), 1);
    await p.click('#popX'); await p.click('#wayA'); assert.equal(await p.evaluate(() => document.activeElement.id), 'mat');
  };

  await Promise.all([epub(), word(), pdf(), pictures(), questions(), many(), away(false), away(true)]);
  assert.deepEqual(errors, []);
  console.log('files ok');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
