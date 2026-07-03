import test from 'node:test';
import assert from 'node:assert/strict';
import { withRetry, retryingFetch, defaultIsRetryable } from '../../src/utils/retry.js';

const noSleep = async () => {};

function retryableError(msg = 'boom') {
  const err = new Error(msg);
  err.retryable = true;
  return err;
}

test('withRetry returns immediately on first success', async () => {
  let calls = 0;
  const result = await withRetry(async () => {
    calls += 1;
    return 'ok';
  }, { sleep: noSleep });
  assert.equal(result, 'ok');
  assert.equal(calls, 1);
});

test('withRetry retries retryable errors then succeeds', async () => {
  let calls = 0;
  const delays = [];
  const result = await withRetry(
    async () => {
      calls += 1;
      if (calls < 3) throw retryableError();
      return 'ok';
    },
    { attempts: 3, baseMs: 100, jitter: false, sleep: async (ms) => delays.push(ms) }
  );
  assert.equal(result, 'ok');
  assert.equal(calls, 3);
  assert.deepEqual(delays, [100, 200]); // exponential backoff
});

test('withRetry gives up after attempts and throws the last error', async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(
      async () => {
        calls += 1;
        throw retryableError(`fail ${calls}`);
      },
      { attempts: 3, sleep: noSleep }
    ),
    /fail 3/
  );
  assert.equal(calls, 3);
});

test('withRetry does not retry non-retryable errors', async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(
      async () => {
        calls += 1;
        throw new Error('validation failed');
      },
      { attempts: 3, sleep: noSleep }
    ),
    /validation failed/
  );
  assert.equal(calls, 1);
});

test('withRetry caps backoff at maxMs', async () => {
  const delays = [];
  let calls = 0;
  await withRetry(
    async () => {
      calls += 1;
      if (calls < 4) throw retryableError();
      return 'ok';
    },
    { attempts: 4, baseMs: 1000, maxMs: 1500, jitter: false, sleep: async (ms) => delays.push(ms) }
  );
  assert.deepEqual(delays, [1000, 1500, 1500]);
});

test('defaultIsRetryable classifies network errors and flags', () => {
  assert.equal(defaultIsRetryable(new TypeError('fetch failed')), true);
  assert.equal(defaultIsRetryable(new Error('connect ECONNREFUSED 1.2.3.4')), true);
  assert.equal(defaultIsRetryable(retryableError()), true);
  assert.equal(defaultIsRetryable(new Error('invalid database id')), false);
});

test('retryingFetch retries 5xx and returns the last response when exhausted', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return { status: 503, ok: false };
  };
  const res = await retryingFetch(fetchImpl, { attempts: 3, sleep: noSleep })('https://x.test/');
  assert.equal(calls, 3);
  assert.equal(res.status, 503); // returned, not thrown — caller's .ok handling applies
});

test('retryingFetch retries 5xx then passes a success through', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return calls < 2 ? { status: 500, ok: false } : { status: 200, ok: true };
  };
  const res = await retryingFetch(fetchImpl, { attempts: 3, sleep: noSleep })('https://x.test/');
  assert.equal(calls, 2);
  assert.equal(res.status, 200);
});

test('retryingFetch retries 429 but not 404', async () => {
  let calls429 = 0;
  await retryingFetch(async () => { calls429 += 1; return { status: 429 }; }, { attempts: 2, sleep: noSleep })('u');
  assert.equal(calls429, 2);

  let calls404 = 0;
  const res = await retryingFetch(async () => { calls404 += 1; return { status: 404 }; }, { attempts: 3, sleep: noSleep })('u');
  assert.equal(calls404, 1);
  assert.equal(res.status, 404);
});

test('retryingFetch retries thrown network errors and rethrows when exhausted', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    throw new TypeError('fetch failed');
  };
  await assert.rejects(
    retryingFetch(fetchImpl, { attempts: 3, sleep: noSleep })('https://x.test/'),
    /fetch failed/
  );
  assert.equal(calls, 3);
});
