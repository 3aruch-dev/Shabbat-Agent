import test from 'node:test';
import assert from 'node:assert/strict';
import { IssuesTracker, issueFromPage, OPEN_STATUSES } from '../../src/api/issues.js';

function issuePage(id, title, status, priority, created, edited) {
  return {
    id,
    created_time: created,
    last_edited_time: edited,
    url: `https://notion.so/${id}`,
    properties: {
      Title: { title: [{ plain_text: title }] },
      Status: { select: { name: status } },
      Priority: { select: { name: priority } },
      Labels: { multi_select: [] },
      Notes: { rich_text: [] },
    },
  };
}

/** Fake NotionClient recording calls. */
function fakeNotion(pages = []) {
  const calls = [];
  return {
    calls,
    configured: true,
    queryDatabase: async (db, opts) => {
      calls.push(['query', db, opts]);
      return pages;
    },
    createPage: async (db, props) => {
      calls.push(['create', db, props]);
      return { id: 'new-1' };
    },
    updatePage: async (id, props) => {
      calls.push(['update', id, props]);
      return { id };
    },
  };
}

test('issueFromPage normalizes a Notion page', () => {
  const issue = issueFromPage(
    issuePage('i1', 'Fix TLS', 'In Progress', 'P1', '2026-07-01T10:00:00Z', '2026-07-02T10:00:00Z')
  );
  assert.equal(issue.title, 'Fix TLS');
  assert.equal(issue.status, 'In Progress');
  assert.equal(issue.priority, 'P1');
  assert.ok(issue.updatedAt instanceof Date);
});

test('listOpen filters to open statuses and sorts by priority', async () => {
  const notion = fakeNotion([
    issuePage('i1', 'Low thing', 'Open', 'P3', '2026-07-01T10:00:00Z', '2026-07-01T10:00:00Z'),
    issuePage('i2', 'Fire', 'Blocked', 'P0', '2026-07-01T10:00:00Z', '2026-07-01T10:00:00Z'),
  ]);
  const tracker = new IssuesTracker(notion, 'db-issues');
  const open = await tracker.listOpen();

  assert.deepEqual(open.map((i) => i.priority), ['P0', 'P3']); // sorted
  const [, , opts] = notion.calls[0];
  assert.equal(opts.filter.or.length, OPEN_STATUSES.length);
});

test('create validates priority and writes the page', async () => {
  const notion = fakeNotion();
  const tracker = new IssuesTracker(notion, 'db-issues');
  await tracker.create('New issue', { priority: 'P1', labels: ['infra'] });

  const [, db, props] = notion.calls[0];
  assert.equal(db, 'db-issues');
  assert.equal(props.Status.select.name, 'Open');
  assert.equal(props.Priority.select.name, 'P1');
  await assert.rejects(tracker.create('Bad', { priority: 'P9' }), /priority must be one of/);
});

test('complete matches by title substring and marks Done', async () => {
  const notion = fakeNotion([
    issuePage('i1', 'Fix webhook TLS', 'Open', 'P1', '2026-07-01T10:00:00Z', '2026-07-01T10:00:00Z'),
  ]);
  const tracker = new IssuesTracker(notion, 'db-issues');
  const match = await tracker.complete('WEBHOOK');
  assert.equal(match.id, 'i1');

  const update = notion.calls.find(([op]) => op === 'update');
  assert.equal(update[2].Status.select.name, 'Done');
  await assert.rejects(tracker.complete('nonexistent'), /no open issue matching/);
});

test('updatesSince filters by last_edited_time and flags new issues', async () => {
  const since = new Date('2026-07-10T16:31:00Z');
  const notion = fakeNotion([
    issuePage('i1', 'Old but edited', 'Open', 'P2', '2026-07-01T10:00:00Z', '2026-07-11T09:00:00Z'),
    issuePage('i2', 'Created on Shabbat', 'Open', 'P2', '2026-07-11T08:00:00Z', '2026-07-11T08:00:00Z'),
  ]);
  const tracker = new IssuesTracker(notion, 'db-issues');
  const updates = await tracker.updatesSince(since);

  const [, , opts] = notion.calls[0];
  assert.equal(opts.filter.timestamp, 'last_edited_time');
  assert.equal(opts.filter.last_edited_time.after, since.toISOString());
  assert.equal(updates.find((i) => i.id === 'i1').isNew, false);
  assert.equal(updates.find((i) => i.id === 'i2').isNew, true);
});

test('unconfigured tracker returns empty lists without network calls', async () => {
  const tracker = new IssuesTracker({ configured: false }, '');
  const origLog = console.log;
  console.log = () => {};
  try {
    assert.deepEqual(await tracker.listOpen(), []);
    assert.deepEqual(await tracker.updatesSince(new Date()), []);
  } finally {
    console.log = origLog;
  }
});
