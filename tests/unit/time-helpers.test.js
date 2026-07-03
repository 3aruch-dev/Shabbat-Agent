import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMinutes,
  minutesUntil,
  getPartsInTz,
  dateAtTz,
  formatTime,
  isoDate,
  isWithinWindow,
  computeReminderSchedule,
} from '../../src/utils/time-helpers.js';

const TZ = 'Asia/Jerusalem';
// Candle lighting Friday 2026-07-10 19:31 Israel time (IDT = UTC+3)
const CANDLES = new Date('2026-07-10T19:31:00+03:00');

test('addMinutes and minutesUntil are inverses', () => {
  const later = addMinutes(CANDLES, 90);
  assert.equal(minutesUntil(later, CANDLES), 90);
  assert.equal(minutesUntil(CANDLES, later), -90);
});

test('getPartsInTz decomposes wall clock correctly in IDT', () => {
  const p = getPartsInTz(CANDLES, TZ);
  assert.deepEqual(
    { y: p.year, m: p.month, d: p.day, hh: p.hour, mm: p.minute, wd: p.weekday },
    { y: 2026, m: 7, d: 10, hh: 19, mm: 31, wd: 5 } // Friday
  );
});

test('dateAtTz builds the correct UTC instant for a wall time (IDT, UTC+3)', () => {
  const noon = dateAtTz(2026, 7, 10, 12, 0, TZ);
  assert.equal(noon.toISOString(), '2026-07-10T09:00:00.000Z');
});

test('dateAtTz handles winter time (IST, UTC+2)', () => {
  const noon = dateAtTz(2026, 1, 16, 12, 0, TZ);
  assert.equal(noon.toISOString(), '2026-01-16T10:00:00.000Z');
});

test('formatTime and isoDate render in the target timezone', () => {
  assert.equal(formatTime(CANDLES, TZ), '19:31');
  assert.equal(isoDate(CANDLES, TZ), '2026-07-10');
  // Same instant in UTC is 16:31 — timezone must matter
  assert.equal(formatTime(CANDLES, 'UTC'), '16:31');
});

test('isWithinWindow includes start, excludes end', () => {
  const now = new Date('2026-07-10T09:00:00Z');
  assert.equal(isWithinWindow(now, now, 15), true);
  assert.equal(isWithinWindow(addMinutes(now, 14), now, 15), true);
  assert.equal(isWithinWindow(addMinutes(now, 15), now, 15), false);
  assert.equal(isWithinWindow(addMinutes(now, -1), now, 15), false);
});

test('computeReminderSchedule produces 4 sorted slots with correct anchors', () => {
  const schedule = computeReminderSchedule(CANDLES, TZ);
  assert.equal(schedule.length, 4);
  const byId = Object.fromEntries(schedule.map((s) => [s.id, s.at]));
  assert.equal(byId.noon.toISOString(), '2026-07-10T09:00:00.000Z'); // 12:00 IDT
  assert.equal(minutesUntil(CANDLES, byId['T-120']), 120);
  assert.equal(minutesUntil(CANDLES, byId['T-30']), 30);
  assert.equal(minutesUntil(CANDLES, byId['T-5']), 5);
  // Sorted ascending
  for (let i = 1; i < schedule.length; i += 1) {
    assert.ok(schedule[i].at >= schedule[i - 1].at);
  }
});
