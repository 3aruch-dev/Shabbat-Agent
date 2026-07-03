/**
 * Post-Shabbat digest — PHASE 2 STUB.
 *
 * Sunday 08:30: aggregate unread Gmail + Linear updates from the
 * Shabbat window, flag urgent items (keywords: urgent, error, down,
 * direct mentions), store in Notion Digests, send via WhatsApp at 09:00.
 */
import { fetchUpdatesSince } from '../api/linear.js';

export async function run(ctx) {
  const { times } = ctx;
  console.log('[digest-generator] PHASE 2 — stub run');
  await fetchUpdatesSince(times.candleLighting);
  console.log('[digest-generator] would aggregate Gmail + Linear and send digest via WhatsApp');
  return { stub: true };
}
