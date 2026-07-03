/**
 * Linear integration — PHASE 2 STUB.
 *
 * Will add a "Shabbat" label to assigned issues and pause notifications
 * before candle lighting, then restore after Havdalah, via the Linear
 * GraphQL API. Also feeds the Sunday digest (issue updates/comments
 * during the Shabbat window).
 */

export async function blockForShabbat() {
  console.log('[linear:PHASE2-STUB] would label issues "Shabbat" and pause notifications');
  return { stub: true };
}

export async function unblockAfterShabbat() {
  console.log('[linear:PHASE2-STUB] would remove "Shabbat" label and resume notifications');
  return { stub: true };
}

export async function fetchUpdatesSince(/* sinceDate */) {
  console.log('[linear:PHASE2-STUB] would fetch issue updates for the digest');
  return [];
}
