// 1.4.6.4 Serbian: every player-facing English string in the code has a Serbian version, the dictionary is well formed,
// and sentences the game puts together at run time come out whole in Serbian.
import test from 'node:test';
import assert from 'node:assert/strict';

// the dictionary is looked up in Serbian Cyrillic for this file (each test file runs in its own process)
globalThis.localStorage = { getItem: () => 'sr-Cyrl', setItem() {} };
const { SR } = await import('../src/i18n/sr.js');
const { t, toLatin } = await import('../src/i18n/i18n.js');
const { missingStrings } = await import('../tools/i18n-scan.mjs');

test('every player-facing string in the code has a Serbian translation', () => {
  const { found, miss } = missingStrings(SR);
  assert.ok(found.size > 2500, `the scanner found only ${found.size} strings`);
  const list = miss.map((m) => `${m.where[0].file}:${m.where[0].line}  ${JSON.stringify(m.text)}`).join('\n');
  assert.equal(miss.length, 0, `${miss.length} string(s) without Serbian (add them to src/i18n/sr/*.js):\n${list}`);
});

// Latin words a Serbian line may keep: key names, file formats, the game's name, language names, Roman numerals
const KEEP = new Set(['Esc', 'Space', 'Shift', 'Ctrl', 'English', 'Srpski', 'IndexedDB', 'JSON', 'JavaScript', 'Imperium', 'III']);
test('the dictionary is well formed: Serbian text, same placeholders as the English', () => {
  for (const [en, sr] of Object.entries(SR)) {
    assert.equal(typeof sr, 'string', en);
    assert.ok(sr.trim().length > 0, `empty translation for ${JSON.stringify(en)}`);
    const a = (en.match(/\{\d\}/g) || []).sort().join(), b = (sr.match(/\{\d\}/g) || []).sort().join();
    assert.equal(b, a, `placeholders differ for ${JSON.stringify(en)}`);
    const latin = (sr.replace(/\{\d\}/g, '').match(/[A-Za-z]{3,}/g) || []).filter((w) => !KEEP.has(w));
    assert.deepEqual(latin, [], `English left in the Serbian for ${JSON.stringify(en)}: ${sr}`);
  }
});

test('names and descriptions kept in data tables are translated', async () => {
  const { CULTURE_GROUPS } = await import('../src/data/cultures.js');
  const { TRAITS } = await import('../src/data/characters.js');
  const { SUCCESSION_LAWS } = await import('../src/data/nobles.js');
  const { PERSONALITIES, GOVERNMENTS } = await import('../src/data/politics.js');
  const { EVENTS } = await import('../src/events/events.js');
  const lower = new Set(Object.keys(SR).map((k) => k.toLowerCase()));
  const need = [];
  for (const g of Object.values(CULTURE_GROUPS)) need.push(g.name, g.desc, g.homeland);
  for (const x of Object.values(TRAITS)) need.push(x.name, x.desc);
  for (const x of Object.values(SUCCESSION_LAWS)) need.push(x.name, x.desc);
  for (const x of Object.values(PERSONALITIES)) need.push(x.name);
  for (const x of Object.values(GOVERNMENTS)) need.push(x.name, x.desc);
  for (const e of Object.values(EVENTS)) need.push(e.title, ...(e.options || []).map((o) => o.label));
  const miss = need.filter((s) => s && !(s in SR) && !lower.has(s.toLowerCase()));
  assert.deepEqual(miss, []);
});

test('sentences built at run time translate whole', () => {
  const cases = [
    ['Declared war on Vasilea (a holy war).', 'Објавио рат: Vasilea (свети рат).'],
    ['Build Stone Quarry 3 in Vasilea.', 'Сагради Каменолом 3 у Vasilea.'],
    ['Merge 2 other armies into it', 'Споји још 2 војске у њу'],
    ['Requires: Civil Law 8, University 11 in capital, at least 3 noble houses loyal for 10 years', 'Захтева: Грађанско право 8, Свеучилиште 11 у престоници, најмање 3 властеоских кућа верних 10 година'],
    ['Jarldom of Ulfelmark pressed 17 prisoners into service and let 77 go home after the battle against Župa of Zlatanište.', 'Jarldom of Ulfelmark присилио 17 заробљеника у службу и пустио 77 кући после битке против Župa of Zlatanište.'],
    ['Battle of Lykaonia: Despotate of Ephelene won (Despotate of Ephelene lost 8, Signoria of Velenello lost 222).', 'Битка код Lykaonia: победио је Despotate of Ephelene (Despotate of Ephelene изгубио 8, Signoria of Velenello изгубио 222).'],
    ['Vasilea: Conquest (threat +5, honour 3)', 'Vasilea: Освајање (претња +5, част 3)'],
    ['New plan: Prepare a war on Vasilea.', 'Нови план: Припреми рат против Vasilea.'],
    ['Upkeep a month, per 100: 21.6 gold, 24 food', 'Месечно издржавање, на 100: 21.6 злата, 24 хране'],
    ['Changing government costs 1500 gold and 25 stability, and is possible once every 10 years.', 'Промена уређења кошта 1500 злата и 25 стабилности и могућа је једном у 10 година.'],
    ['Build (3)', 'Гради (3)'],
    ['Tactics 1', 'Тактика 1'],
    ['Proclaim tolerance of other faiths.', 'Прогласи трпељивост према другим верама.'],
    ['unlikely ⓘ', 'мало вероватно ⓘ'],
    ['Violant, 32 (head)', 'Violant, 32 (глава)'],
    ['Kneževina of Vasilea', 'Kneževina of Vasilea'], // generated realm names stay as generated
  ];
  for (const [en, sr] of cases) assert.equal(t(en), sr, en);
  assert.equal(toLatin('Љубљана и Њива, ЏАК'), 'Ljubljana i Njiva, DŽAK');
});
