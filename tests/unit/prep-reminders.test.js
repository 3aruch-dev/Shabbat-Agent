import test from 'node:test';
import assert from 'node:assert/strict';
import { dueReminders } from '../../src/workflows/prep-reminders.js';
import { remainingTasks, DEFAULT_PREP_TASKS } from '../../src/utils/notion-templates.js';
import { parseEnvFile } from '../../src/config.js';

const TZ = 'Asia/Jerusalem';
const CANDLES = new Date('2026-07-10T19:31:00+03:00'); // Friday 19:31 IDT

test('noon reminder is due when cron fires at 12:00 local', () => {
  const now = new Date('2026-07-10T09:00:00Z'); // 12:00 IDT
  const due = dueReminders(CANDLES, TZ, now, 15);
  assert.deepEqual(due.map((r) => r.id), ['noon']);
});

test('T-120 reminder is due exactly 2 hours before candles', () => {
  const now = new Date('2026-07-10T14:31:00Z'); // 17:31 IDT = candles - 120
  const due = dueReminders(CANDLES, TZ, now, 15);
  assert.deepEqual(due.map((r) => r.id), ['T-120']);
});

test('T-30 and T-5 land in one window when the window is wide enough', () => {
  const now = new Date('2026-07-10T16:00:00Z'); // 19:00 IDT: T-30 at 19:01, T-5 at 19:26
  const due = dueReminders(CANDLES, TZ, now, 30);
  assert.deepEqual(due.map((r) => r.id), ['T-30', 'T-5']);
});

test('nothing is due mid-morning', () => {
  const now = new Date('2026-07-10T06:00:00Z'); // 09:00 IDT
  assert.deepEqual(dueReminders(CANDLES, TZ, now, 15), []);
});

test('no double-send: consecutive windows never share a reminder', () => {
  const window = 15;
  const seen = new Map();
  // Sweep the whole Friday in 15-min cron ticks
  for (let t = Date.parse('2026-07-10T00:00:00Z'); t < Date.parse('2026-07-10T20:00:00Z'); t += window * 60000) {
    for (const r of dueReminders(CANDLES, TZ, new Date(t), window)) {
      seen.set(r.id, (seen.get(r.id) || 0) + 1);
    }
  }
  assert.deepEqual(
    Object.fromEntries([...seen.entries()].sort()),
    { noon: 1, 'T-120': 1, 'T-30': 1, 'T-5': 1 }
  );
});

test('remainingTasks drops tasks whose slot has fully passed', () => {
  // 90 minutes before candles: shopping (-360) is long gone,
  // "Set table" (-120 + 30min) ends at -90 → boundary, excluded
  const now = new Date(CANDLES.getTime() - 90 * 60000);
  const remaining = remainingTasks(DEFAULT_PREP_TASKS, CANDLES, now);
  const names = remaining.map((t) => t.task);
  assert.ok(!names.includes('Shop for groceries'));
  assert.ok(names.includes('Shower / get ready'));
  assert.ok(names.includes('Light candles'));
});

test('parseEnvFile handles comments, quotes, and blank lines', () => {
  const parsed = parseEnvFile('# comment\nFOO=bar\nQUOTED="a b"\n\nEMPTY=\nNOEQ');
  assert.deepEqual(parsed, { FOO: 'bar', QUOTED: 'a b', EMPTY: '' });
});
