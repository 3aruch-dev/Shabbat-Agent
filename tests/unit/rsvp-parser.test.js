import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRsvp } from '../../src/workflows/rsvp-handler.js';

test('parses a plain yes', () => {
  assert.equal(parseRsvp('Yes!').status, 'Confirmed');
  assert.equal(parseRsvp('Sure, count me in').status, 'Confirmed');
});

test('parses a decline', () => {
  assert.equal(parseRsvp("Sorry, can't make it this week").status, 'Declined');
  assert.equal(parseRsvp('No').status, 'Declined');
});

test('parses maybe, including "not sure" (which contains "sure")', () => {
  assert.equal(parseRsvp('Maybe, will confirm Thursday').status, 'Maybe');
  assert.equal(parseRsvp("I'm not sure yet").status, 'Maybe');
});

test('parses Hebrew responses', () => {
  assert.equal(parseRsvp('כן, נגיע בשמחה').status, 'Confirmed');
  assert.equal(parseRsvp('מצטערת, לא אגיע').status, 'Declined');
  assert.equal(parseRsvp('אולי, אעדכן').status, 'Maybe');
});

test('extracts dietary restrictions', () => {
  const r = parseRsvp("Yes! I'm vegetarian and gluten-free");
  assert.equal(r.status, 'Confirmed');
  assert.deepEqual(r.dietary.sort(), ['Gluten-Free', 'Vegetarian']);
});

test('extracts Hebrew dietary restrictions', () => {
  const r = parseRsvp('כן! אני צמחוני');
  assert.deepEqual(r.dietary, ['Vegetarian']);
});

test('extracts what the guest is bringing', () => {
  const r = parseRsvp("Yes, I'll bring wine and dessert");
  assert.equal(r.bringing, 'wine and dessert');
});

test('extracts headcount', () => {
  assert.equal(parseRsvp("Yes! We're 3 people").headcount, 3);
  assert.equal(parseRsvp('Coming, party of 4').headcount, 4);
});

test('unknown when unclassifiable', () => {
  const r = parseRsvp('What time does it start?');
  assert.equal(r.status, 'Unknown');
});
