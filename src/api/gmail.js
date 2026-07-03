/**
 * Gmail auto-responder — PHASE 2 STUB.
 *
 * Will set/unset the vacation responder around Shabbat via the Gmail API
 * (users.settings.updateVacation). Requires OAuth2 refresh-token flow.
 *
 * See docs/API-INTEGRATIONS.md for the planned request shape.
 */

export async function setAutoResponder({ startTime, endTime } = {}) {
  console.log(
    `[gmail:PHASE2-STUB] would enable auto-responder from ${startTime} to ${endTime}`
  );
  return { stub: true };
}

export async function clearAutoResponder() {
  console.log('[gmail:PHASE2-STUB] would disable auto-responder');
  return { stub: true };
}
