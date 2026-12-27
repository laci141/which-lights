import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const cut = (from, to) => html.slice(html.indexOf(from), html.indexOf(to));
const { LANGS, WORDS, T, BONES } = Function(`${cut('const TRY', '// ---------- state')}${cut('const BONES', '// Lines such as')}return { LANGS, WORDS, T, BONES };`)();
const codes = LANGS.map(([code]) => code), others = codes.filter((c) => c !== 'en');

// Sample input for every text that is a function: enough numbers to meet each plural form
const SAY = {
  spaceFb: [[2, 1], [4, 1], [4, 3], [4, 4]], resB: [[1, 1], [2, 1], [1, 2]], bookP: [[1, true], [25, true], [1, false], [125, false]],
  took: [[3, 3, true], [3, 9, true], [2, 2, false], [2, 4, false]], jobN: [[3, 25]], qOf: [[2, 8]], sumH: [[1, 8], [5, 25]], waitN: [[2, 5]],
  roomsN: [[1, 1], [5, 2], [25, 21]], roomSays: [[3, 'waiting'], [8, 'full'], [4, 'playing']], upYes: [[true], [false]], timeOf: [[3.4]],
  wins: [['Ada']], waitHost: [['Ada']], ago: [[.5], [1], [3], [25], [72], [600]], scanC: [[1], [20]], step2: [['ChatGPT']], awayStep: [['ChatGPT']], pagesN: [[1], [2], [12], [120]], gotN: [[23, 100]], bkLast: [['1.2.2027']], bkDue: [[12], [25], [101]], bkDone: [[3, 1, 2]], playing: [[3, 8]],
  wrong: [[{ left: 2 }]], pin: [[{ left: 1 }]], short: [[{ have: [31, 4] }]],
};
const flat = (value, path = '', out = {}) => {
  if (typeof value === 'function') (SAY[path.split('.').pop()] || [[1], [2], [21]]).forEach((args, i) => flat(value(...args), `${path}(${i})`, out));
  else if (value && typeof value === 'object') Object.keys(value).forEach((k) => flat(value[k], path ? `${path}.${k}` : k, out));
  else out[path] = value;
  return out;
};
const texts = Object.fromEntries(codes.map((c) => [c, flat(T[c])]));
// 0.74 and 0,74 are the same number, and so are 60,000 and 60.000 and 60 000
const numbers = (s) => (s.replace(/<[^>]*>/g, ' ').replace(/(\d)[.,\s](?=000\b)/g, '$1').replace(/(\d),(?=\d)/g, '$1.').match(/\d+(?:\.\d+)?/g) || []).sort();

test('the page offers Hungarian, English, Romanian and German', () => {
  assert.deepEqual(codes, ['hu', 'en', 'ro', 'de']);
  for (const list of [WORDS, T, BONES]) assert.deepEqual(Object.keys(list).sort(), [...codes].sort());
});

test('every language has every text, and none is empty', () => {
  for (const c of others) {
    // The list of example files may differ from language to language
    const keys = (l) => Object.keys(texts[l]).filter((k) => !k.startsWith('files4'));
    assert.deepEqual(keys(c).sort(), keys('en').sort(), c);
    for (const [k, v] of Object.entries(texts[c])) {
      assert.equal(typeof v, 'string', `${c} ${k}`);
      if (texts.en[k] !== '') assert.ok(v.trim(), `${c} ${k} is empty`);
      assert.doesNotMatch(v, /undefined|NaN|\[object/, `${c} ${k}`);
    }
  }
});

test('the numbers and sources are the same in every language', () => {
  const links = (s) => s.match(/href="[^"]+"/g) || [];
  for (const c of others) for (const [k, v] of Object.entries(texts[c])) {
    if (k.startsWith('files4') || /^(ago\(1|scanC\(0)\)$/.test(k)) continue; // "one hour" and "one page" are words in some languages
    assert.deepEqual(numbers(v), numbers(texts.en[k]), `${c} ${k}: ${v}`);
    assert.deepEqual(links(v), links(texts.en[k]), `${c} ${k}`);
  }
});

test('no English text is left over', () => {
  const same = /^(film\.\d\.2|groups\.\d\.1|tomorrow|marks\.\d|upYes.*|pause|top\.1|files4\.\d\.0|langs.*)$/; // keys, file types and words that are equal in two languages
  for (const c of others) for (const [k, v] of Object.entries(texts[c])) {
    if (/[a-z]{3}/i.test(v) && v === texts.en[k]) assert.match(k, same, `${c} ${k}: ${v}`);
    assert.doesNotMatch(v, /\b(the|your|you|with|and|this|questions)\b/i, `${c} ${k}: ${v}`);
  }
});

test('each language uses its own letters and marks', () => {
  assert.doesNotMatch(JSON.stringify([texts.ro, WORDS.ro, BONES.ro]), /[şţŞŢ]/, 'Romanian needs a comma below, not a cedilla');
  const letters = { ro: /[őűßäöü]/i, de: /[őűăâîșțáéíóú]/i, hu: /[ßäăâîșț]/i, en: /[őűßäöüăâîșț]/i };
  for (const c of codes) for (const [k, v] of Object.entries(texts[c])) {
    if (k.startsWith('files4') || /^langs/.test(k)) continue;
    assert.doesNotMatch(v, letters[c], `${c} ${k}: ${v}`);
  }
});

test('the word pairs and the bone quiz work in every language', () => {
  const answers = (c) => BONES[c][1].map(([, a]) => a).filter((a) => /^\d+$/.test(a));
  for (const c of codes) {
    const words = WORDS[c].flat();
    assert.equal(words.length, 16, c); assert.equal(new Set(words).size, 16, c);
    const [name, cards] = BONES[c];
    assert.ok(name); assert.equal(cards.length, 8, c); assert.deepEqual(answers(c), ['206', '7', '12'], c);
    for (const [q, a, wrong] of cards) {
      assert.match(q, /\?$/, q);
      if (wrong) assert.equal(new Set([a, ...wrong]).size, 4, q); else assert.match(a, /^\d+$/);
    }
  }
});

test('the example files exist, and the question files hold the bone quiz', () => {
  const here = readdirSync(new URL('../public/examples/', import.meta.url));
  for (const c of codes) for (const [file] of T[c].files4) if (!file.startsWith('https:')) assert.ok(here.includes(file), `${c} ${file}`);
  for (const [c, file] of Object.entries({ hu: 'emberi-csontok', en: 'human-bones', ro: 'oasele-omului', de: 'menschliche-knochen' })) {
    const lines = readFileSync(new URL(`../public/examples/${file}.txt`, import.meta.url), 'utf8').trim().split(/\r?\n/);
    assert.deepEqual(lines.map((l) => l.split(' | ')[0]), BONES[c][1].map(([q, a]) => `${q} = ${a}`), file);
  }
});
