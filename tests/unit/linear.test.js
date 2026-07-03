import test from 'node:test';
import assert from 'node:assert/strict';
import { LinearClient, SHABBAT_LABEL } from '../../src/api/linear.js';

const ok = (body) => ({ ok: true, status: 200, json: async () => body });

function liveClient(responder) {
  const calls = [];
  const impl = async (url, init) => {
    const payload = JSON.parse(init.body);
    calls.push(payload);
    return ok(responder(payload));
  };
  const client = new LinearClient(
    { apiKey: 'lin_test', dryRun: false, retry: { attempts: 1, sleep: async () => {} } },
    impl
  );
  return { client, calls };
}

test('myOpenIssues filters out completed/canceled states', async () => {
  const { client, calls } = liveClient(() => ({
    data: { viewer: { assignedIssues: { nodes: [{ id: 'i1', identifier: 'LIN-1', title: 'T' }] } } },
  }));
  const issues = await client.myOpenIssues();
  assert.equal(issues.length, 1);
  assert.ok(calls[0].query.includes('nin: ["completed", "canceled"]'));
});

test('ensureShabbatLabel returns the existing label without creating', async () => {
  const { client, calls } = liveClient((payload) => {
    if (payload.query.includes('issueLabels')) {
      return { data: { issueLabels: { nodes: [{ id: 'label-1' }] } } };
    }
    throw new Error('should not create');
  });
  assert.equal(await client.ensureShabbatLabel(), 'label-1');
  assert.equal(calls.length, 1);
});

test('ensureShabbatLabel creates the label when missing', async () => {
  const { client } = liveClient((payload) => {
    if (payload.query.includes('issueLabelCreate')) {
      assert.equal(payload.variables.name, SHABBAT_LABEL);
      return { data: { issueLabelCreate: { issueLabel: { id: 'label-new' } } } };
    }
    return { data: { issueLabels: { nodes: [] } } };
  });
  assert.equal(await client.ensureShabbatLabel(), 'label-new');
});

test('blockForShabbat labels every open issue and returns the exact set', async () => {
  const addLabelCalls = [];
  const { client } = liveClient((payload) => {
    if (payload.query.includes('assignedIssues')) {
      return {
        data: {
          viewer: {
            assignedIssues: {
              nodes: [
                { id: 'i1', identifier: 'LIN-1', title: 'A' },
                { id: 'i2', identifier: 'LIN-2', title: 'B' },
              ],
            },
          },
        },
      };
    }
    if (payload.query.includes('issueLabels')) {
      return { data: { issueLabels: { nodes: [{ id: 'label-1' }] } } };
    }
    if (payload.query.includes('issueAddLabel')) {
      addLabelCalls.push(payload.variables);
      return { data: { issueAddLabel: { success: true } } };
    }
    throw new Error(`unexpected query: ${payload.query.slice(0, 40)}`);
  });

  const origLog = console.log;
  console.log = () => {};
  let result;
  try {
    result = await client.blockForShabbat();
  } finally {
    console.log = origLog;
  }
  assert.deepEqual(result.issueIds, ['i1', 'i2']);
  assert.equal(result.labelId, 'label-1');
  assert.equal(addLabelCalls.length, 2);
});

test('restoreAfterShabbat removes the label from the recorded ids', async () => {
  const removed = [];
  const { client } = liveClient((payload) => {
    removed.push(payload.variables.issueId);
    return { data: { issueRemoveLabel: { success: true } } };
  });
  const origLog = console.log;
  console.log = () => {};
  try {
    await client.restoreAfterShabbat(['i1', 'i2'], 'label-1');
  } finally {
    console.log = origLog;
  }
  assert.deepEqual(removed, ['i1', 'i2']);
});

test('GraphQL errors surface as thrown errors', async () => {
  const { client } = liveClient(() => ({ errors: [{ message: 'rate limited' }] }));
  await assert.rejects(client.myOpenIssues(), /rate limited/);
});

test('dry-run mutations never touch the network; reads still work', async () => {
  let mutated = false;
  const impl = async (url, init) => {
    const payload = JSON.parse(init.body);
    if (payload.query.includes('mutation')) mutated = true;
    return ok({ data: { viewer: { assignedIssues: { nodes: [] } } } });
  };
  const client = new LinearClient({ apiKey: 'k', dryRun: true }, impl);
  const origLog = console.log;
  console.log = () => {};
  try {
    await client.myOpenIssues(); // read: passes through
    await client.addLabel('i1', 'l1'); // mutation: dry-run
    await client.removeLabel('i1', 'l1');
    assert.equal(await client.ensureShabbatLabel(), 'DRY_RUN_LABEL_ID');
  } finally {
    console.log = origLog;
  }
  assert.equal(mutated, false);
});
