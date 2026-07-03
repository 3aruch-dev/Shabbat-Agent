import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShabbatItems, fetchShabbatTimes } from '../../src/api/hebcal.js';

// Fixture captured from the live API (July 2026, Tel Aviv)
const FIXTURE_ITEMS = [
  {
    title: 'Candle lighting: 19:33',
    date: '2026-07-03T19:33:00+03:00',
    category: 'candles',
    memo: 'Parashat Pinchas',
  },
  {
    title: 'Parashat Pinchas',
    date: '2026-07-04',
    category: 'parashat',
    hebrew: 'פרשת פינחס',
    leyning: { torah: 'Numbers 25:10-30:1', haftarah: 'Jeremiah 1:1-2:3' },
    link: 'https://hebcal.com/s/5786i/41',
  },
  { title: 'Havdalah: 20:33', date: '2026-07-04T20:33:00+03:00', category: 'havdalah' },
];

test('parseShabbatItems extracts candles, havdalah, and parsha', () => {
  const parsed = parseShabbatItems(FIXTURE_ITEMS);
  assert.equal(parsed.candleLighting.toISOString(), '2026-07-03T16:33:00.000Z');
  assert.equal(parsed.havdalah.toISOString(), '2026-07-04T17:33:00.000Z');
  assert.equal(parsed.parsha.name, 'Parashat Pinchas');
  assert.equal(parsed.parsha.hebrew, 'פרשת פינחס');
  assert.equal(parsed.parsha.torah, 'Numbers 25:10-30:1');
});

test('parseShabbatItems tolerates missing items', () => {
  const parsed = parseShabbatItems([]);
  assert.equal(parsed.candleLighting, null);
  assert.equal(parsed.havdalah, null);
  assert.equal(parsed.parsha, null);
});

test('fetchShabbatTimes builds the right URL and parses the response', async () => {
  let requestedUrl;
  const fetchImpl = async (url) => {
    requestedUrl = new URL(url);
    return {
      ok: true,
      json: async () => ({ items: FIXTURE_ITEMS, location: { tzid: 'Asia/Jerusalem' } }),
    };
  };

  const result = await fetchShabbatTimes({
    latitude: 32.0853,
    longitude: 34.7818,
    timezone: 'Asia/Jerusalem',
    candleLightingMins: 18,
    fetchImpl,
  });

  assert.equal(requestedUrl.origin + requestedUrl.pathname, 'https://www.hebcal.com/shabbat');
  assert.equal(requestedUrl.searchParams.get('cfg'), 'json');
  assert.equal(requestedUrl.searchParams.get('tzid'), 'Asia/Jerusalem');
  assert.equal(requestedUrl.searchParams.get('b'), '18');
  assert.equal(result.parsha.name, 'Parashat Pinchas');
  assert.ok(result.candleLighting instanceof Date);
});

test('fetchShabbatTimes throws on HTTP error', async () => {
  const fetchImpl = async () => ({ ok: false, status: 500, statusText: 'Server Error' });
  await assert.rejects(
    fetchShabbatTimes({ latitude: 0, longitude: 0, timezone: 'UTC', fetchImpl }),
    /Hebcal API error: 500/
  );
});
