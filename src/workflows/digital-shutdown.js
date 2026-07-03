/**
 * Digital shutdown workflow — PHASE 2 STUB.
 *
 * Friday, candle lighting − 2h: enable Gmail auto-responder, label
 * Linear issues "Shabbat" and pause notifications, record Away Status
 * in Notion. Reversed after Havdalah by message-queue.js.
 */
import { setAutoResponder } from '../api/gmail.js';
import { blockForShabbat } from '../api/linear.js';

export async function run(ctx) {
  const { times } = ctx;
  console.log('[digital-shutdown] PHASE 2 — stub run');
  await setAutoResponder({
    startTime: times.candleLighting.toISOString(),
    endTime: times.havdalah.toISOString(),
  });
  await blockForShabbat();
  return { stub: true };
}
