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
import { createIssuesTracker } from './api/issues.js';

export async function buildContext({ dryRun } = {}) {
  const config = getConfig();
  if (dryRun !== undefined) config.dryRun = dryRun;

  const times = await fetchShabbatTimes({
    latitude: config.location.latitude,
    longitude: config.location.longitude,
    timezone: config.location.timezone,
    candleLightingMins: config.location.candleLightingMins,
  });

  const notion = createNotionClient(config);
  return {
    config,
    times,
    messenger: createMessenger(config, times),
    notion,
    gmail: createGmailClient(config),
    issues: createIssuesTracker(config, notion),
    now: new Date(),
  };
}
