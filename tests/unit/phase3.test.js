import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShabbatItems } from '../../src/api/hebcal.js';
import { computeStats, formatReport } from '../../src/workflows/analytics.js';

/* ── Holiday-aware Hebcal parsing ───────────────────────────── */

test('multiple candles/havdalah items: window = earliest candles → latest havdalah', () => {
  // Erev Chag Thursday flowing into Shabbat (e.g. Rosh Hashana → Shabbat)
  const parsed = parseShabbatItems([
    { title: 'Candle lighting: 18:10', date: '2026-09-11T18:10:00+03:00', category: 'candles' },
    { title: 'Candle lighting: 19:05', date: '2026-09-10T19:05:00+03:00', category: 'candles' },
    { title: 'Rosh Hashana 5787', date: '2026-09-11', category: 'holiday', yomtov: true },
    { title: 'Havdalah: 19:59', date: '2026-09-12T19:59:00+03:00', category: 'havdalah' },
  ]);
  assert.equal(parsed.candleLighting.toISOString(), '2026-09-10T16:05:00.000Z'); // Thursday
  assert.equal(parsed.havdalah.toISOString(), '2026-09-12T16:59:00.000Z'); // Saturday night
  assert.equal(parsed.allCandles.length, 2);
  assert.equal(parsed.isYomTov, true);
});

test('regular week: single candles item behaves as before, isYomTov false', () => {
  const parsed = parseShabbatItems([
    { title: 'Candle lighting: 19:33', date: '2026-07-03T19:33:00+03:00', category: 'candles' },
    { title: 'Havdalah: 20:33', date: '2026-07-04T20:33:00+03:00', category: 'havdalah' },
  ]);
  assert.equal(parsed.isYomTov, false);
  assert.equal(parsed.allCandles.length, 1);
  assert.equal(parsed.candleLighting.toISOString(), '2026-07-03T16:33:00.000Z');
});

test('non-yomtov holiday items (e.g. minor fasts) do not set isYomTov', () => {
  const parsed = parseShabbatItems([
    { title: 'Candle lighting', date: '2026-07-03T19:33:00+03:00', category: 'candles' },
    { title: 'Havdalah', date: '2026-07-04T20:33:00+03:00', category: 'havdalah' },
    { title: 'Tzom Tammuz', date: '2026-07-02', category: 'holiday' },
  ]);
  assert.equal(parsed.isYomTov, false);
  assert.equal(parsed.holidays.length, 1);
});

/* ── Analytics ──────────────────────────────────────────────── */

function rsvpRow(guest, status, week, dietary = []) {
  return {
    properties: {
      Guest: { title: [{ plain_text: guest }] },
      Status: { select: { name: status } },
      Week: { rich_text: [{ plain_text: week }] },
      'Dietary Restrictions': { multi_select: dietary.map((name) => ({ name })) },
    },
  };
}

const RSVPS = [
  rsvpRow('Sarah', 'Confirmed', 'Shabbat 2026-07-10', ['Vegetarian']),
  rsvpRow('Sarah', 'Confirmed', 'Shabbat 2026-07-17', ['Vegetarian']),
  rsvpRow('David', 'Confirmed', 'Shabbat 2026-07-10'),
  rsvpRow('Rivka', 'Declined', 'Shabbat 2026-07-10'),
  rsvpRow('Eli', 'Invited', 'Shabbat 2026-07-17'),
];

test('computeStats aggregates counts, rates, top guests, dietary mix', () => {
  const stats = computeStats(RSVPS, [{}, {}, {}]);
  assert.equal(stats.invites, 5);
  assert.equal(stats.confirmed, 3);
  assert.equal(stats.declined, 1);
  assert.equal(stats.unanswered, 1);
  assert.equal(stats.responseRate, 80);
  assert.equal(stats.weeksWithGuests, 2);
  assert.equal(stats.mealPlans, 3);
  assert.deepEqual(stats.topGuests[0], { name: 'Sarah', count: 2 });
  assert.deepEqual(stats.dietaryMix, [{ tag: 'Vegetarian', count: 2 }]);
});

test('computeStats handles empty data without dividing by zero', () => {
  const stats = computeStats([], []);
  assert.equal(stats.responseRate, 0);
  assert.deepEqual(stats.topGuests, []);
});

test('formatReport renders every section', () => {
  const report = formatReport(computeStats(RSVPS, [{}, {}]));
  assert.ok(report.includes('Meal plans created: 2'));
  assert.ok(report.includes('✅ 3'));
  assert.ok(report.includes('Sarah — 2×'));
  assert.ok(report.includes('Vegetarian (2)'));
});
