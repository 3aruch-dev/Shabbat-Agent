/**
 * Timezone-aware time helpers.
 *
 * All internal times are JS Date objects (UTC under the hood).
 * Formatting/decomposition for a specific IANA timezone is done via Intl,
 * so no timezone library is required.
 */

const MIN_MS = 60 * 1000;

/** Add minutes to a Date, returning a new Date. */
export function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * MIN_MS);
}

/** Whole minutes from `from` until `to` (negative if `to` is in the past). */
export function minutesUntil(to, from = new Date()) {
  return Math.round((to.getTime() - from.getTime()) / MIN_MS);
}

/**
 * Decompose a Date into wall-clock parts for a timezone.
 * Returns { year, month, day, hour, minute, second, weekday } where
 * weekday is 0=Sunday..6=Saturday and month is 1-12.
 */
export function getPartsInTz(date, timezone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = Object.fromEntries(
    dtf.formatToParts(date).map((p) => [p.type, p.value])
  );
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24, // Intl may return "24" for midnight
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: weekdays[parts.weekday],
  };
}

/**
 * Construct the UTC instant corresponding to a wall-clock time in a
 * timezone (e.g. "Friday 12:00 in Asia/Jerusalem"). Uses a two-pass
 * offset correction, which is exact except at DST transitions.
 */
export function dateAtTz(year, month, day, hour, minute, timezone) {
  let guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (let i = 0; i < 2; i += 1) {
    const p = getPartsInTz(new Date(guess), timezone);
    const actual = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const wanted = Date.UTC(year, month - 1, day, hour, minute, 0);
    guess += wanted - actual;
  }
  return new Date(guess);
}

/** "HH:MM" in the given timezone. */
export function formatTime(date, timezone) {
  const p = getPartsInTz(date, timezone);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** "Friday, July 10" style date in the given timezone. */
export function formatDate(date, timezone, locale = 'en-US') {
  return new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

/** ISO YYYY-MM-DD for a Date's wall-clock date in a timezone. */
export function isoDate(date, timezone) {
  const p = getPartsInTz(date, timezone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * True when `target` falls inside [now, now + windowMins).
 * Used by the self-gating reminder scheduler: cron fires every N minutes
 * and each run sends only reminders whose anchor lands in its window,
 * so nothing fires twice and nothing is skipped.
 */
export function isWithinWindow(target, now, windowMins) {
  const diff = target.getTime() - now.getTime();
  return diff >= 0 && diff < windowMins * MIN_MS;
}

/**
 * The most recent Friday (calendar date in `timezone`), as a Date at
 * 12:00 UTC — suitable for Hebcal's gy/gm/gd params. Friday → today.
 * Used by the Sunday digest to find *last* week's Shabbat window.
 */
export function lastFriday(now, timezone) {
  const p = getPartsInTz(now, timezone);
  const daysSinceFriday = (p.weekday - 5 + 7) % 7; // Fri 0, Sat 1, Sun 2, …
  return new Date(Date.UTC(p.year, p.month - 1, p.day - daysSinceFriday, 12, 0, 0));
}

/**
 * Compute the Friday reminder schedule anchored to candle lighting.
 * Returns an array of { id, label, at } sorted by time.
 */
export function computeReminderSchedule(candleLighting, timezone) {
  const p = getPartsInTz(candleLighting, timezone);
  const noon = dateAtTz(p.year, p.month, p.day, 12, 0, timezone);
  const schedule = [
    { id: 'noon', label: 'Friday 12pm checklist', at: noon },
    { id: 'T-120', label: '2 hours before candle lighting', at: addMinutes(candleLighting, -120) },
    { id: 'T-30', label: '30 minutes before candle lighting', at: addMinutes(candleLighting, -30) },
    { id: 'T-5', label: '5 minutes before candle lighting', at: addMinutes(candleLighting, -5) },
  ];
  return schedule.sort((a, b) => a.at - b.at);
}
