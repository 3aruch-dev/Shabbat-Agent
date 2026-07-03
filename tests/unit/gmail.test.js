import test from 'node:test';
import assert from 'node:assert/strict';
import { GmailClient } from '../../src/api/gmail.js';

const CANDLES = new Date('2026-07-10T19:31:00+03:00');
const BACK = new Date('2026-07-11T20:46:00+03:00');

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, init });
    for (const [match, responder] of routes) {
      if (url.includes(match)) return responder(url, init);
    }
    throw new Error(`unrouted fetch: ${url}`);
  };
  return { impl, calls };
}

const ok = (body) => ({ ok: true, status: 200, json: async () => body });

function liveClient(routes) {
  const { impl, calls } = fakeFetch([
    ['oauth2.googleapis.com/token', () => ok({ access_token: 'AT_test' })],
    ...routes,
  ]);
  const client = new GmailClient(
    {
      clientId: 'id',
      clientSecret: 'secret',
      refreshToken: 'rt',
      dryRun: false,
      retry: { attempts: 1, sleep: async () => {} },
    },
    impl
  );
  return { client, calls };
}

test('setVacation PUTs the window with epoch-ms strings', async () => {
  const { client, calls } = liveClient([
    ['/settings/vacation', (url, init) => ok(JSON.parse(init.body))],
  ]);
  await client.setVacation({ start: CANDLES, end: BACK });

  const put = calls.find((c) => c.url.includes('/settings/vacation'));
  const body = JSON.parse(put.init.body);
  assert.equal(put.init.method, 'PUT');
  assert.equal(body.enableAutoReply, true);
  assert.equal(body.startTime, String(CANDLES.getTime()));
  assert.equal(body.endTime, String(BACK.getTime()));
  assert.equal(put.init.headers.Authorization, 'Bearer AT_test');
});

test('token is exchanged once and cached across calls', async () => {
  const { client, calls } = liveClient([
    ['/settings/vacation', () => ok({})],
  ]);
  await client.setVacation({ start: CANDLES, end: BACK });
  await client.clearVacation();
  const tokenCalls = calls.filter((c) => c.url.includes('oauth2.googleapis.com'));
  assert.equal(tokenCalls.length, 1);
});

test('clearVacation disables the responder', async () => {
  const { client, calls } = liveClient([
    ['/settings/vacation', (url, init) => ok(JSON.parse(init.body))],
  ]);
  await client.clearVacation();
  const body = JSON.parse(calls.find((c) => c.url.includes('/settings/vacation')).init.body);
  assert.deepEqual(body, { enableAutoReply: false });
});

test('sendEmail base64url-encodes a valid RFC822 message', async () => {
  const { client, calls } = liveClient([
    ['/messages/send', (url, init) => ok(JSON.parse(init.body))],
  ]);
  await client.sendEmail({ to: 'a@b.co', subject: 'Hi', body: 'Shavua tov!' });
  const { raw } = JSON.parse(calls.find((c) => c.url.includes('/messages/send')).init.body);
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  assert.ok(decoded.includes('To: a@b.co'));
  assert.ok(decoded.includes('Subject: Hi'));
  assert.ok(decoded.includes('Shavua tov!'));
});

test('listUnreadSince queries with epoch seconds and parses headers', async () => {
  const { client, calls } = liveClient([
    ['/messages/m1', () =>
      ok({ payload: { headers: [{ name: 'From', value: 'Alice <a@x.co>' }, { name: 'Subject', value: 'S3 alert' }] } })],
    ['/messages?q=', () => ok({ messages: [{ id: 'm1' }] })],
  ]);
  const since = new Date('2026-07-10T16:31:00Z');
  const emails = await client.listUnreadSince(since);

  const listCall = calls.find((c) => c.url.includes('/messages?q='));
  assert.ok(decodeURIComponent(listCall.url).includes(`after:${Math.floor(since.getTime() / 1000)}`));
  assert.deepEqual(emails, [{ id: 'm1', from: 'Alice <a@x.co>', subject: 'S3 alert' }]);
});

test('dry-run and unconfigured clients never touch the network', async () => {
  let fetched = false;
  const impl = async () => { fetched = true; };
  const dry = new GmailClient({ clientId: 'i', clientSecret: 's', refreshToken: 'r', dryRun: true }, impl);
  const unconfigured = new GmailClient({ dryRun: false }, impl);

  const origLog = console.log;
  console.log = () => {};
  try {
    assert.equal((await dry.setVacation({ start: CANDLES, end: BACK })).skipped, true);
    assert.equal((await unconfigured.sendEmail({ to: 'x', subject: 'y', body: 'z' })).skipped, true);
    assert.deepEqual(await unconfigured.listUnreadSince(CANDLES), []);
  } finally {
    console.log = origLog;
  }
  assert.equal(fetched, false);
});
