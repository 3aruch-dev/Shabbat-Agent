/**
 * Agent context — shared setup for every workflow.
 *
 * Loads config, fetches this week's Shabbat times from Hebcal, and
 * constructs the Notion and Twilio clients. Workflows receive this
 * context so they stay small and testable.
 */
import { getConfig } from './config.js';
import { fetchShabbatTimes } from './api/hebcal.js';
import { createMessenger } from './api/twilio.js';
import { createNotionClient } from './api/notion.js';
import { createGmailClient } from './api/gmail.js';
import { createLinearClient } from './api/linear.js';

export async function buildContext({ dryRun } = {}) {
  const config = getConfig();
  if (dryRun !== undefined) config.dryRun = dryRun;

  const times = await fetchShabbatTimes({
    latitude: config.location.latitude,
    longitude: config.location.longitude,
    timezone: config.location.timezone,
    candleLightingMins: config.location.candleLightingMins,
  });

  return {
    config,
    times,
    messenger: createMessenger(config, times),
    notion: createNotionClient(config),
    gmail: createGmailClient(config),
    linear: createLinearClient(config),
    now: new Date(),
  };
}
