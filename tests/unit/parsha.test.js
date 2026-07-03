import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizeParshaName,
  lookupParsha,
  sefariaLink,
  formatParshaMessage,
} from '../../src/workflows/parsha-summary.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../');
const DATA = JSON.parse(readFileSync(resolve(ROOT, 'data/parshiot.json'), 'utf8'));
delete DATA.$comment;

test('dataset covers all 54 parshiot with theme and 3 prompts each', () => {
  const keys = Object.keys(DATA);
  assert.equal(keys.length, 54);
  for (const [key, entry] of Object.entries(DATA)) {
    assert.ok(entry.name, `${key} missing name`);
    assert.ok(entry.hebrew, `${key} missing hebrew`);
    assert.ok(entry.theme.length > 40, `${key} theme too short`);
    assert.equal(entry.prompts.length, 3, `${key} should have 3 prompts`);
  }
});

test('normalizeParshaName strips prefix, case, and punctuation', () => {
  assert.equal(normalizeParshaName('Parashat Lech-Lecha'), 'lechlecha');
  assert.equal(normalizeParshaName("Beha'alotcha"), 'behaalotcha');
  assert.equal(normalizeParshaName("Sh'lach"), 'shlach');
  assert.equal(normalizeParshaName("Ha'Azinu"), 'haazinu');
  assert.equal(normalizeParshaName('Chayei Sara'), 'chayeisara');
});

test('every Hebcal-style single name resolves', () => {
  const hebcalNames = [
    'Parashat Bereshit', 'Parashat Noach', 'Parashat Lech-Lecha', 'Parashat Vayera',
    'Parashat Chayei Sara', 'Parashat Toldot', 'Parashat Vayetzei', 'Parashat Vayishlach',
    'Parashat Vayeshev', 'Parashat Miketz', 'Parashat Vayigash', 'Parashat Vayechi',
    'Parashat Shemot', 'Parashat Vaera', 'Parashat Bo', 'Parashat Beshalach',
    'Parashat Yitro', 'Parashat Mishpatim', 'Parashat Terumah', 'Parashat Tetzaveh',
    'Parashat Ki Tisa', 'Parashat Vayakhel', 'Parashat Pekudei', 'Parashat Vayikra',
    'Parashat Tzav', 'Parashat Shmini', 'Parashat Tazria', 'Parashat Metzora',
    'Parashat Achrei Mot', 'Parashat Kedoshim', 'Parashat Emor', 'Parashat Behar',
    'Parashat Bechukotai', 'Parashat Bamidbar', 'Parashat Nasso', "Parashat Beha'alotcha",
    "Parashat Sh'lach", 'Parashat Korach', 'Parashat Chukat', 'Parashat Balak',
    'Parashat Pinchas', 'Parashat Matot', 'Parashat Masei', 'Parashat Devarim',
    'Parashat Vaetchanan', 'Parashat Eikev', "Parashat Re'eh", 'Parashat Shoftim',
    'Parashat Ki Teitzei', 'Parashat Ki Tavo', 'Parashat Nitzavim', 'Parashat Vayeilech',
    "Parashat Ha'Azinu", 'Parashat Vezot Haberakhah',
  ];
  assert.equal(hebcalNames.length, 54);
  for (const name of hebcalNames) {
    const { entries, missing } = lookupParsha(name, DATA);
    assert.equal(missing.length, 0, `unmatched: ${name}`);
    assert.equal(entries.length, 1, `expected single entry for ${name}`);
  }
});

test('double portions resolve to two entries', () => {
  const doubles = [
    'Parashat Vayakhel-Pekudei', 'Parashat Tazria-Metzora', 'Parashat Achrei Mot-Kedoshim',
    'Parashat Behar-Bechukotai', 'Parashat Chukat-Balak', 'Parashat Matot-Masei',
    'Parashat Nitzavim-Vayeilech',
  ];
  for (const name of doubles) {
    const { entries, missing } = lookupParsha(name, DATA);
    assert.equal(missing.length, 0, `unmatched in: ${name}`);
    assert.equal(entries.length, 2, `expected two entries for ${name}`);
  }
});

test('variant transliterations resolve via aliases', () => {
  for (const [variant, expected] of [
    ['Parashat Mattot-Masei', 2],
    ['Parashat Naso', 1],
    ['Parashat Shelach', 1],
  ]) {
    const { entries, missing } = lookupParsha(variant, DATA);
    assert.equal(missing.length, 0, `unmatched: ${variant}`);
    assert.equal(entries.length, expected, variant);
  }
});

test('Lech-Lecha is not mistaken for a double portion', () => {
  const { entries } = lookupParsha('Parashat Lech-Lecha', DATA);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, 'Lech-Lecha');
});

test('sefariaLink encodes the Torah reference', () => {
  assert.equal(
    sefariaLink('Numbers 25:10-30:1'),
    'https://www.sefaria.org/Numbers.25.10-30.1'
  );
});

test('formatParshaMessage renders single portion with 3 prompts', () => {
  const { entries } = lookupParsha('Parashat Balak', DATA);
  const msg = formatParshaMessage({
    parsha: { name: 'Parashat Balak', hebrew: 'פרשת בלק', torah: 'Numbers 22:2-25:9' },
    entries,
    weekLabel: 'Friday, July 3',
  });
  assert.ok(msg.includes('*Balak*'));
  assert.ok(msg.includes('*Portion*: Numbers 22:2-25:9'));
  assert.ok(msg.includes('1. '));
  assert.ok(msg.includes('3. '));
  assert.ok(!msg.includes('4. '));
  assert.ok(msg.includes('sefaria.org'));
  assert.ok(msg.includes('Shabbat Shalom'));
});

test('formatParshaMessage merges double portions with ≤4 alternating prompts', () => {
  const { entries } = lookupParsha('Parashat Matot-Masei', DATA);
  const msg = formatParshaMessage({
    parsha: { name: 'Parashat Matot-Masei', hebrew: 'מטות־מסעי', torah: 'Numbers 30:2-36:13' },
    entries,
    weekLabel: 'Friday, July 10',
  });
  assert.ok(msg.includes('Theme — Matot'));
  assert.ok(msg.includes('Theme — Masei'));
  assert.ok(msg.includes('4. '));
  assert.ok(!msg.includes('5. '));
});
