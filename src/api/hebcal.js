/**
 * Hebcal API client — halachic times and Torah portion.
 * https://www.hebcal.com/home/developer-apis
 *
 * Free, no auth. The /shabbat endpoint returns candle lighting, Havdalah,
 * and the parsha for the upcoming (or a specific) Shabbat.
 */

import { retryingFetch } from '../utils/retry.js';

const HEBCAL_SHABBAT_URL = 'https://www.hebcal.com/shabbat';

/**
 * Parse Hebcal /shabbat items into a normalized ShabbatTimes object.
 * Exported separately so it can be unit-tested with fixtures.
 */
export function parseShabbatItems(items = []) {
  // Holiday weeks can carry multiple candles/havdalah items (e.g. Chag
  // on Friday flowing into Shabbat). The observed window spans the
  // EARLIEST candle lighting to the LATEST Havdalah — reminders,
  // auto-away, and the Shabbat guard all anchor correctly that way.
  const allCandles = items
    .filter((i) => i.category === 'candles')
    .map((i) => new Date(i.date))
    .sort((a, b) => a - b);
  const allHavdalah = items
    .filter((i) => i.category === 'havdalah')
    .map((i) => new Date(i.date))
    .sort((a, b) => a - b);

  const parashat = items.find((i) => i.category === 'parashat');
  const holidays = items
    .filter((i) => i.category === 'holiday')
    .map((i) => ({ title: i.title, date: i.date, hebrew: i.hebrew, yomtov: Boolean(i.yomtov) }));

  return {
    candleLighting: allCandles[0] || null,
    havdalah: allHavdalah[allHavdalah.length - 1] || null,
    allCandles,
    allHavdalah,
    isYomTov: holidays.some((h) => h.yomtov),
    parsha: parashat
      ? {
          name: parashat.title,
          hebrew: parashat.hebrew || '',
          date: parashat.date,
          torah: parashat.leyning?.torah || '',
          haftarah: parashat.leyning?.haftarah || '',
          link: parashat.link || '',
        }
      : null,
    holidays,
  };
}

/**
 * Fetch Shabbat times for a location.
 *
 * @param {object} opts
 * @param {number} opts.latitude
 * @param {number} opts.longitude
 * @param {string} opts.timezone   IANA timezone, e.g. "Asia/Jerusalem"
 * @param {number} [opts.candleLightingMins=18]  minutes before sunset
 * @param {Date}   [opts.date]     any date in the target week (optional)
 * @param {function} [opts.fetchImpl]  injectable fetch for testing
 * @returns {Promise<{candleLighting: Date, havdalah: Date, parsha: object, holidays: array, location: object}>}
 */
export async function fetchShabbatTimes({
  latitude,
  longitude,
  timezone,
  candleLightingMins = 18,
  date,
  fetchImpl = fetch,
}) {
  // Offline mode: HEBCAL_FIXTURE_FILE points at a saved API response.
  // Used for network-restricted development. An explicitly injected
  // fetchImpl (tests) takes precedence over the fixture.
  if (process.env.HEBCAL_FIXTURE_FILE && fetchImpl === fetch) {
    const { readFileSync } = await import('node:fs');
    const data = JSON.parse(readFileSync(process.env.HEBCAL_FIXTURE_FILE, 'utf8'));
    const parsed = parseShabbatItems(data.items);
    console.log(`[hebcal] using fixture ${process.env.HEBCAL_FIXTURE_FILE}`);
    return { ...parsed, location: data.location, title: data.title };
  }

  const params = new URLSearchParams({
    cfg: 'json',
    latitude: String(latitude),
    longitude: String(longitude),
    tzid: timezone,
    b: String(candleLightingMins),
    M: 'on', // Havdalah at tzeit (nightfall) rather than a fixed offset
    leyning: 'on',
  });
  if (date) {
    params.set('gy', String(date.getUTCFullYear()));
    params.set('gm', String(date.getUTCMonth() + 1));
    params.set('gd', String(date.getUTCDate()));
  }

  // Wrap the default fetch with the retry policy; an injected fetchImpl
  // (tests) keeps raw semantics so failure cases stay observable.
  const doFetch = fetchImpl === fetch ? retryingFetch(fetch) : fetchImpl;

  const url = `${HEBCAL_SHABBAT_URL}?${params}`;
  const res = await doFetch(url);
  if (!res.ok) {
    throw new Error(`Hebcal API error: ${res.status} ${res.statusText} (${url})`);
  }
  const data = await res.json();
  const parsed = parseShabbatItems(data.items);

  if (!parsed.candleLighting || !parsed.havdalah) {
    throw new Error(
      `Hebcal response missing candles/havdalah items for ${url}`
    );
  }

  return { ...parsed, location: data.location, title: data.title };
}
