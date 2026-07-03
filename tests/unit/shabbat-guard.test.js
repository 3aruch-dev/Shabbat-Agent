import test from 'node:test';
import assert from 'node:assert/strict';
import { shabbatWindow, isDuringShabbat, SHABBAT_BUFFER_MINS } from '../../src/utils/shabbat-guard.js';
import { Messenger } from '../../src/api/twilio.js';

const TIMES = {
  candleLighting: new Date('2026-07-10T19:31:00+03:00'),
  havdalah: new Date('2026-07-11T20:31:00+03:00'),
};
const WINDOW = shabbatWindow(TIMES);

const DURING = new Date('2026-07-11T12:00:00+03:00'); // Shabbat afternoon
const BEFORE = new Date('2026-07-10T15:00:00+03:00'); // Friday afternoon
const AFTER = new Date('2026-07-11T20:46:00+03:00'); // Havdalah + 15

test('shabbatWindow spans candles to havdalah + buffer', () => {
  assert.equal(WINDOW.start.getTime(), TIMES.candleLighting.getTime());
  assert.equal(WINDOW.end.getTime(), TIMES.havdalah.getTime() + SHABBAT_BUFFER_MINS * 60000);
});

test('isDuringShabbat boundaries: inclusive start, exclusive end', () => {
  assert.equal(isDuringShabbat(WINDOW, BEFORE), false);
  assert.equal(isDuringShabbat(WINDOW, TIMES.candleLighting), true);
  assert.equal(isDuringShabbat(WINDOW, DURING), true);
  assert.equal(isDuringShabbat(WINDOW, AFTER), false);
  assert.equal(isDuringShabbat(null, DURING), false); // unarmed guard
});

function liveMessenger({ now, allowDuringShabbat } = {}) {
  // Configured + not dry-run = live mode; fetch must never be reached
  const fetchImpl = async () => {
    throw new Error('network call attempted despite Shabbat guard');
  };
  return new Messenger(
    {
      accountSid: 'AC_test',
      authToken: 'token',
      whatsappFrom: 'whatsapp:+1000',
      smsFrom: '+1000',
      dryRun: false,
      shabbatWindow: WINDOW,
      allowDuringShabbat,
      now: () => now,
      retry: { attempts: 1, sleep: async () => {} },
    },
    fetchImpl
  );
}

test('live send during Shabbat throws before any network call', async () => {
  const m = liveMessenger({ now: DURING });
  await assert.rejects(m.sendWhatsApp('+972500000001', 'hi'), /Shabbat guard/);
  await assert.rejects(m.sendSMS('+972500000001', 'hi'), /Shabbat guard/);
});

test('sendToContact never falls back to SMS around the guard', async () => {
  const m = liveMessenger({ now: DURING });
  await assert.rejects(
    m.sendToContact({ name: 'Sarah', whatsapp: '+972500000001', sms: '+972500000001' }, { whatsapp: 'hi', sms: 'hi' }),
    /Shabbat guard/
  );
});

test('live send outside the window proceeds to the network layer', async () => {
  const m = liveMessenger({ now: BEFORE });
  // Guard passes → our fake fetch throws its own marker error
  await assert.rejects(m.sendWhatsApp('+972500000001', 'hi'), /network call attempted/);
});

test('allowDuringShabbat lets the post-Havdalah job through', async () => {
  const m = liveMessenger({ now: DURING, allowDuringShabbat: true });
  await assert.rejects(m.sendWhatsApp('+972500000001', 'hi'), /network call attempted/);
});

test('dry-run during Shabbat warns but still logs the message', async () => {
  const m = new Messenger({
    dryRun: true,
    shabbatWindow: WINDOW,
    now: () => DURING,
    whatsappFrom: 'whatsapp:+1000',
  });
  const warnings = [];
  const origWarn = console.warn;
  const origLog = console.log;
  console.warn = (msg) => warnings.push(msg);
  console.log = () => {};
  try {
    const res = await m.sendWhatsApp('+972500000001', 'hi');
    assert.equal(res.dryRun, true);
    assert.ok(warnings.some((w) => w.includes('SHABBAT GUARD')));
  } finally {
    console.warn = origWarn;
    console.log = origLog;
  }
});
