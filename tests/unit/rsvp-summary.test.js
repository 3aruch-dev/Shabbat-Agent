import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeRsvps } from '../../src/workflows/rsvp-summary.js';
import { parseRsvp, handleInbound } from '../../src/workflows/rsvp-handler.js';

function rsvpRow(guest, status, dietary = []) {
  return {
    properties: {
      Guest: { title: [{ plain_text: guest }] },
      Status: { select: { name: status } },
      'Dietary Restrictions': { multi_select: dietary.map((name) => ({ name })) },
    },
  };
}

test('summarizeRsvps buckets by status and rolls up dietary tags', () => {
  const summary = summarizeRsvps([
    rsvpRow('Sarah', 'Confirmed', ['Vegetarian']),
    rsvpRow('David', 'Confirmed'),
    rsvpRow('Rivka', 'Declined'),
    rsvpRow('Noa', 'Maybe', ['Gluten-Free']),
    rsvpRow('Eli', 'Invited'),
  ]);
  assert.deepEqual(summary.confirmed, ['Sarah', 'David']);
  assert.deepEqual(summary.declined, ['Rivka']);
  assert.deepEqual(summary.maybe, ['Noa']);
  assert.deepEqual(summary.pending, ['Eli']);
  // Maybe-guest dietary counts too (might come!)
  assert.deepEqual(summary.dietary, ['Gluten-Free', 'Vegetarian']);
});

test('summarizeRsvps handles empty input', () => {
  const summary = summarizeRsvps([]);
  assert.deepEqual(summary.confirmed, []);
  assert.deepEqual(summary.dietary, []);
});

/* ── Button fast path in the inbound handler ────────────────── */

function buttonCtx() {
  const sent = [];
  return {
    sent,
    config: {
      dryRun: true,
      location: { timezone: 'Asia/Jerusalem' },
      notion: { databases: { guests: '', rsvps: '' } },
    },
    times: {
      candleLighting: new Date('2026-07-10T19:31:00+03:00'),
      havdalah: new Date('2026-07-11T20:31:00+03:00'),
    },
    notion: {
      configured: false,
      createPage: async (db, props) => sent.push(['notion', props]),
      updatePage: async () => {},
      queryDatabase: async () => [],
    },
    messenger: {
      sendToContact: async (contact, bodies) => sent.push(['msg', bodies.whatsapp]),
    },
  };
}

test('ButtonPayload overrides free-text status; text still adds dietary', async () => {
  const ctx = buttonCtx();
  const origLog = console.log;
  console.log = () => {};
  let result;
  try {
    result = await handleInbound(ctx, {
      From: 'whatsapp:+972500000001',
      Body: "I'm vegetarian by the way", // no yes/no keywords
      ButtonPayload: 'rsvp_yes',
    });
  } finally {
    console.log = origLog;
  }
  assert.equal(result.status, 'Confirmed');
  assert.deepEqual(result.dietary, ['Vegetarian']);
});

test('ButtonText fallback ("Maybe 🤔") resolves when payload is absent', async () => {
  const ctx = buttonCtx();
  const origLog = console.log;
  console.log = () => {};
  let result;
  try {
    result = await handleInbound(ctx, {
      From: 'whatsapp:+972500000001',
      Body: '',
      ButtonText: 'Maybe 🤔',
    });
  } finally {
    console.log = origLog;
  }
  assert.equal(result.status, 'Maybe');
});

test('plain free text still parses without buttons', () => {
  assert.equal(parseRsvp('yes!').status, 'Confirmed');
});
