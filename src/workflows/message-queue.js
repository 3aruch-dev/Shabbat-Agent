/**
 * Message queue processor — PHASE 2 STUB.
 *
 * Saturday, Havdalah + 15 min: disable Gmail auto-responder, restore
 * Linear, and send every Message Queue item with Status = "Queued"
 * (staggered to avoid spam), marking them "Sent" in Notion.
 */
import { clearAutoResponder } from '../api/gmail.js';
import { unblockAfterShabbat } from '../api/linear.js';

export async function run(ctx) {
  console.log('[message-queue] PHASE 2 — stub run');
  await clearAutoResponder();
  await unblockAfterShabbat();
  console.log('[message-queue] would process Notion Message Queue items (Status = Queued)');
  return { stub: true, processed: 0 };
}
