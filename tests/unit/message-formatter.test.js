import test from 'node:test';
import assert from 'node:assert/strict';
import {
  smsTruncate,
  guestInvitation,
  prepReminder,
  mealPlanSummary,
  rsvpHostSummary,
} from '../../src/utils/message-formatter.js';

const TZ = 'Asia/Jerusalem';
const CANDLES = new Date('2026-07-10T19:31:00+03:00');

test('smsTruncate keeps short messages intact and flattens newlines', () => {
  assert.equal(smsTruncate('Hello\nworld'), 'Hello world');
});

test('smsTruncate caps at 160 chars with ellipsis', () => {
  const long = 'x'.repeat(300);
  const out = smsTruncate(long);
  assert.equal(out.length, 160);
  assert.ok(out.endsWith('…'));
});

test('guestInvitation renders both channels within limits', () => {
  const { whatsapp, sms } = guestInvitation({
    guestName: 'Sarah',
    hostName: 'Baruch',
    date: 'Friday, July 10',
    time: '19:31',
    location: 'Florentin, Tel Aviv',
  });
  assert.ok(whatsapp.includes('Sarah'));
  assert.ok(whatsapp.includes('Florentin'));
  assert.ok(sms.length <= 160, `SMS too long: ${sms.length}`);
});

test('prepReminder includes candle time and remaining tasks', () => {
  const tasks = [{ task: 'Set table', duration: 30 }];
  const { whatsapp, sms } = prepReminder({ slot: 'T-120', tasks, candleLighting: CANDLES, timezone: TZ });
  assert.ok(whatsapp.includes('19:31'));
  assert.ok(whatsapp.includes('Set table'));
  assert.ok(sms.length <= 160);
});

test('prepReminder T-5 slot omits the checklist', () => {
  const tasks = [{ task: 'Set table', duration: 30 }];
  const { whatsapp } = prepReminder({ slot: 'T-5', tasks, candleLighting: CANDLES, timezone: TZ });
  assert.ok(!whatsapp.includes('Set table'));
  assert.ok(whatsapp.includes('Shabbat Shalom'));
});

test('mealPlanSummary lists menu and shopping items', () => {
  const { whatsapp } = mealPlanSummary({
    menu: { Main: { name: 'Chicken with Dates' }, Dessert: null },
    guestCount: 4,
    shoppingList: [{ name: 'Dates', quantity: 12, unit: 'whole' }],
    candleLighting: CANDLES,
    timezone: TZ,
  });
  assert.ok(whatsapp.includes('Chicken with Dates'));
  assert.ok(whatsapp.includes('12 whole Dates'));
  assert.ok(whatsapp.includes('Guests: 4'));
});

test('rsvpHostSummary counts and lists names', () => {
  const { whatsapp, sms } = rsvpHostSummary({
    confirmed: ['Sarah', 'David'],
    declined: [],
    pending: ['Rivka'],
    dietary: ['Vegetarian'],
  });
  assert.ok(whatsapp.includes('Confirmed: 2 — Sarah, David'));
  assert.ok(whatsapp.includes('Vegetarian'));
  assert.ok(sms.length <= 160);
});
