/**
 * Retry with exponential backoff + jitter (Phase 2 §3.6).
 *
 * Policy: retry network errors and HTTP 429/5xx; never retry other 4xx.
 * All knobs are injectable so tests run instantly.
 */

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Default classification: network-ish errors and errors flagged retryable. */
export function defaultIsRetryable(err) {
  if (err?.retryable === true) return true;
  if (err?.name === 'TypeError') return true; // undici: "fetch failed"
  return /fetch failed|network|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i.test(
    err?.message || ''
  );
}

/**
 * Run `fn`, retrying on retryable failures.
 *
 * @param {function} fn
 * @param {object} [opts]
 * @param {number}   [opts.attempts=3]   total attempts (1 = no retry)
 * @param {number}   [opts.baseMs=1000]  first backoff delay
 * @param {number}   [opts.maxMs=15000]  backoff cap
 * @param {boolean}  [opts.jitter=true]  randomize delay to 50–100%
 * @param {function} [opts.sleep]        injectable delay fn (tests)
 * @param {function} [opts.isRetryable]  error classifier
 * @param {function} [opts.onRetry]      observer: (err, attempt, delayMs)
 */
export async function withRetry(fn, opts = {}) {
  const {
    attempts = 3,
    baseMs = 1000,
    maxMs = 15000,
    jitter = true,
    sleep = sleepMs,
    isRetryable = defaultIsRetryable,
    onRetry,
  } = opts;

  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === attempts || !isRetryable(err)) throw err;
      let delay = Math.min(baseMs * 2 ** (attempt - 1), maxMs);
      if (jitter) delay *= 0.5 + Math.random() * 0.5;
      if (onRetry) onRetry(err, attempt, delay);
      await sleep(delay);
    }
  }
  throw lastErr; // unreachable, defensive
}

/**
 * Wrap a fetch implementation with the retry policy.
 *
 * HTTP 429/5xx responses are retried; if attempts are exhausted, the
 * last response is RETURNED (not thrown) so callers keep their normal
 * "!res.ok → throw with API message" handling. Other statuses pass
 * through immediately. Network errors are retried, then rethrown.
 */
export function retryingFetch(fetchImpl = fetch, opts = {}) {
  return (url, init) =>
    withRetry(async () => {
      const res = await fetchImpl(url, init);
      if (res.status === 429 || res.status >= 500) {
        const err = new Error(`HTTP ${res.status} from ${typeof url === 'string' ? url : url.url}`);
        err.retryable = true;
        err.response = res;
        throw err;
      }
      return res;
    }, opts).catch((err) => {
      if (err.response) return err.response; // exhausted: surface last response
      throw err;
    });
}
