import test from 'node:test';
import assert from 'node:assert/strict';
import { run as runShutdown } from '../../src/workflows/digital-shutdown.js';
import { run as runQueue } from '../../src/workflows/message-queue.js';
import { formatDigest, isUrgent } from '../../src/workflows/digest-generator.js';
import { lastFriday } from '../../src/utils/time-helpers.js';

const TZ = 'Asia/Jerusalem';
const TIMES = {
  candleLighting: new Date('2026-07-10T19:31:00+03:00'),
  havdalah: new Date('2026-07-11T20:31:00+03:00'),
  parsha: { name: 'Parashat Mattot-Masei' },
};

/** Minimal fake context with call recording. */
function fakeCtx({ now, queueItems = [], awayRows = [] } = {}) {
  const calls = { gmail: [], issues: [], notion: [], messenger: [] };
  return {
    calls,
    config: {
      dryRun: true,
      location: { timezone: TZ },
      owner: { name: 'Baruch', whatsapp: '+972', sms: '+972' },
      notion: { databases: { awayStatus: 'db-away', messageQueue: 'db-queue', digests: 'db-digest' } },
      defaults: { reminderWindowMins: 15, queueStaggerMs: 0, digestMaxItems: 5 },
    },
    times: TIMES,
    now,
    gmail: {
      setVacation: async (o) => calls.gmail.push(['setVacation', o]),
      clearVacation: async () => calls.gmail.push(['clearVacation']),
      sendEmail: async (o) => calls.gmail.push(['sendEmail', o]),
    },
    issues: {
      listOpen: async () => {
        calls.issues.push(['listOpen']);
        return [
          { id: 'i1', title: 'Fix webhook TLS', priority: 'P1' },
          { id: 'i2', title: 'Seed recipes', priority: 'P2' },
        ];
      },
      updatesSince: async () => [],
    },
    notion: {
      configured: true,
      createPage: async (db, props) => calls.notion.push(['create', db, props]),
      updatePage: async (id, props) => calls.notion.push(['update', id, props]),
      queryDatabase: async (db) => (db === 'db-queue' ? queueItems : awayRows),
    },
    messenger: {
      allowDuringShabbat: false,
      sendWhatsApp: async (to, body) => calls.messenger.push(['whatsapp', to, body]),
      sendToContact: async (c, bodies) => calls.messenger.push(['contact', c.name, bodies]),
    },
    sleep: async () => {},
  };
}

/* ── digital-shutdown gating ────────────────────────────────── */

test('shutdown skips when candles-120 is outside the window', async () => {
  const ctx = fakeCtx({ now: new Date('2026-07-10T08:00:00Z') }); // 11:00 IDT
  const result = await runShutdown(ctx, {});
  assert.equal(result.skipped, true);
  assert.equal(ctx.calls.gmail.length, 0);
});

test('shutdown runs when candles-120 falls in the window', async () => {
  // candles 19:31 IDT → anchor 17:31 IDT = 14:31 UTC
  const ctx = fakeCtx({ now: new Date('2026-07-10T14:30:00Z') });
  const result = await runShutdown(ctx, {});
  assert.equal(result.openIssues.length, 2);

  const [, vacation] = ctx.calls.gmail.find(([op]) => op === 'setVacation');
  assert.equal(vacation.start.getTime(), TIMES.candleLighting.getTime());
  assert.equal(vacation.end.getTime(), TIMES.havdalah.getTime() + 15 * 60000);

  const [, db, props] = ctx.calls.notion.find(([op]) => op === 'create');
  assert.equal(db, 'db-away');
  assert.equal(props['Open Issues Count'].number, 2);
  const snapshot = JSON.parse(props['Open Issues Snapshot'].rich_text[0].text.content);
  assert.deepEqual(snapshot[0], { id: 'i1', title: 'Fix webhook TLS', priority: 'P1' });
});

test('shutdown --force overrides the gate', async () => {
  const ctx = fakeCtx({ now: new Date('2026-07-08T08:00:00Z') }); // Wednesday
  const result = await runShutdown(ctx, { force: true });
  assert.equal(result.skipped, undefined);
});

/* ── message-queue (reopen) ─────────────────────────────────── */

function queueItem(id, type, recipient, content, status = 'Queued') {
  return {
    id,
    properties: {
      Type: { select: { name: type } },
      'Channel/Recipient': { rich_text: [{ plain_text: recipient }] },
      Content: { rich_text: [{ plain_text: content }] },
      Status: { select: { name: status } },
    },
  };
}

function awayRow(id) {
  return {
    id,
    properties: {
      'Away Set?': { checkbox: true },
    },
  };
}

test('reopen skips before havdalah+15', async () => {
  const ctx = fakeCtx({ now: new Date('2026-07-11T12:00:00Z') });
  const result = await runQueue(ctx, {});
  assert.equal(result.skipped, true);
});

test('reopen clears Gmail, closes Away Status, sends and marks queue items', async () => {
  // havdalah+15 = 20:46 IDT = 17:46 UTC
  const ctx = fakeCtx({
    now: new Date('2026-07-11T17:45:00Z'),
    queueItems: [
      queueItem('q1', 'Email', 'team@x.co | Weekly update', 'We shipped it.'),
      queueItem('q2', 'WhatsApp', '+972500000009', 'Shavua tov!'),
    ],
    awayRows: [awayRow('a1')],
  });

  const result = await runQueue(ctx, {});
  assert.equal(result.sent, 2);
  assert.equal(result.failed, 0);
  assert.equal(ctx.messenger.allowDuringShabbat, true);

  assert.ok(ctx.calls.gmail.some(([op]) => op === 'clearVacation'));
  const [, email] = ctx.calls.gmail.find(([op]) => op === 'sendEmail');
  assert.deepEqual(email, { to: 'team@x.co', subject: 'Weekly update', body: 'We shipped it.' });
  assert.ok(ctx.calls.messenger.some(([ch, to]) => ch === 'whatsapp' && to === '+972500000009'));

  // Away row deactivated + both items marked Sent
  const updates = ctx.calls.notion.filter(([op]) => op === 'update');
  assert.ok(updates.some(([, id, props]) => id === 'a1' && props['Away Set?'].checkbox === false));
  const sentUpdates = updates.filter(([, , props]) => props.Status?.select?.name === 'Sent');
  assert.equal(sentUpdates.length, 2);
});

test('reopen marks unsupported items Failed and continues', async () => {
  const ctx = fakeCtx({
    now: new Date('2026-07-11T17:45:00Z'),
    queueItems: [
      queueItem('q1', 'LinkedIn', '', 'A post'),
      queueItem('q2', 'WhatsApp', '+972500000009', 'Shavua tov!'),
    ],
  });
  const origError = console.error;
  console.error = () => {};
  let result;
  try {
    result = await runQueue(ctx, {});
  } finally {
    console.error = origError;
  }
  assert.equal(result.sent, 1);
  assert.equal(result.failed, 1);
  const failed = ctx.calls.notion.find(([op, id]) => op === 'update' && id === 'q1');
  assert.equal(failed[2].Status.select.name, 'Failed');
  assert.ok(failed[2].Error.rich_text[0].text.content.includes('unsupported'));
});

/* ── digest formatting ──────────────────────────────────────── */

test('isUrgent flags alert keywords, ignores normal text', () => {
  assert.equal(isUrgent('[URGENT] S3 bucket alert'), true);
  assert.equal(isUrgent('prod issue: API down'), true);
  assert.equal(isUrgent('Weekly newsletter'), false);
});

test('formatDigest floats urgent items and truncates sections', () => {
  const emails = [
    { from: 'AWS <no@aws>', subject: 'ALERT: S3 error rate' },
    ...Array.from({ length: 7 }, (_, i) => ({ from: `p${i}@x.co`, subject: `News ${i}` })),
  ];
  const issueUpdates = [
    { title: 'Fix webhook TLS', status: 'In Progress', priority: 'P0', labels: [], isNew: true },
    { title: 'Seed recipes', status: 'Open', priority: 'P2', labels: [], isNew: false },
  ];
  const digest = formatDigest({ emails, issueUpdates, weekLabel: 'Friday, July 10', maxItems: 5 });

  assert.ok(digest.indexOf('Needs attention') < digest.indexOf('*📧 Email*'));
  assert.ok(digest.includes('ALERT: S3 error rate'));
  assert.ok(digest.includes('[P0] Fix webhook TLS')); // P0 floats to Needs attention
  assert.ok(digest.includes('…and 3 more')); // 8 emails, 5 shown
  assert.ok(digest.includes('Fix webhook TLS — In Progress (new)'));
});

test('formatDigest reports per-source failures instead of dying', () => {
  const digest = formatDigest({
    emails: [],
    issueUpdates: [],
    emailError: 'token expired',
    weekLabel: 'Friday, July 10',
  });
  assert.ok(digest.includes('Gmail fetch failed'));
  assert.ok(digest.includes('No updates'));
});

/* ── lastFriday ─────────────────────────────────────────────── */

test('lastFriday from Sunday/Saturday/Friday in Israel time', () => {
  const sunday = new Date('2026-07-12T05:30:00Z'); // Sun 08:30 IDT
  assert.equal(lastFriday(sunday, TZ).toISOString(), '2026-07-10T12:00:00.000Z');
  const saturday = new Date('2026-07-11T18:00:00Z');
  assert.equal(lastFriday(saturday, TZ).toISOString(), '2026-07-10T12:00:00.000Z');
  const friday = new Date('2026-07-10T10:00:00Z');
  assert.equal(lastFriday(friday, TZ).toISOString(), '2026-07-10T12:00:00.000Z');
  // Month boundary: Sunday Aug 2 → Friday Jul 31
  const aug = new Date('2026-08-02T05:30:00Z');
  assert.equal(lastFriday(aug, TZ).toISOString(), '2026-07-31T12:00:00.000Z');
});
