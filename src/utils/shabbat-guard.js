/**
 * Shabbat guard (Phase 2 §2, FR6).
 *
 * No outbound message may be sent during the Shabbat window
 * [candle lighting, Havdalah + buffer), regardless of which workflow
 * misbehaves. Enforced inside the Messenger — the same layer as
 * dry-run — so no code path can bypass it.
 *
 * Notion writes are deliberately NOT guarded: they are passive data
 * capture (e.g. recording an RSVP from a non-observant guest who
 * replies on Saturday), not an intrusion on anyone's Shabbat.
 */
import { addMinutes } from './time-helpers.js';

/** Minutes after Havdalah before the agent considers Shabbat over. */
export const SHABBAT_BUFFER_MINS = 15;

/**
 * Build the guarded window from Hebcal times.
 * @param {{candleLighting: Date, havdalah: Date}} times
 * @returns {{start: Date, end: Date}}
 */
export function shabbatWindow(times, bufferMins = SHABBAT_BUFFER_MINS) {
  return {
    start: times.candleLighting,
    end: addMinutes(times.havdalah, bufferMins),
  };
}

/** True when `now` falls inside the window (inclusive start, exclusive end). */
export function isDuringShabbat(window, now = new Date()) {
  if (!window) return false;
  return now >= window.start && now < window.end;
}
