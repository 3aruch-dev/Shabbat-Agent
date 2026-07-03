/**
 * RSVP summary workflow — Thursday evening (spec §5.4, flow 2).
 *
 * Aggregates this week's RSVPs from Notion and sends the host a
 * summary: who's confirmed, who declined, who hasn't answered, and
 * the combined dietary picture for menu planning.
 */
import { read } from '../api/notion.js';
import { rsvpHostSummary } from '../utils/message-formatter.js';
import { isoDate } from '../utils/time-helpers.js';

/**
 * Pure: fold RSVP rows into summary lists. Exported for tests.
 * @param {array} rows  Notion RSVP pages (already filtered to this week)
 */
export function summarizeRsvps(rows) {
  const buckets = { confirmed: [], declined: [], maybe: [], pending: [] };
  const dietary = new Set();

  for (const row of rows) {
    const guest = read.title(row, 'Guest');
    const status = read.select(row, 'Status');
    if (status === 'Confirmed') {
      buckets.confirmed.push(guest);
      for (const tag of read.multiSelect(row, 'Dietary Restrictions')) dietary.add(tag);
    } else if (status === 'Declined') {
      buckets.declined.push(guest);
    } else if (status === 'Maybe') {
      buckets.maybe.push(guest);
      for (const tag of read.multiSelect(row, 'Dietary Restrictions')) dietary.add(tag);
    } else {
      buckets.pending.push(guest);
    }
  }
  return { ...buckets, dietary: [...dietary].sort() };
}

export async function run(ctx) {
  const { config, times, notion, messenger } = ctx;
  const tz = config.location.timezone;
  const weekKey = `Shabbat ${isoDate(times.candleLighting, tz)}`;

  if (!notion.configured || !config.notion.databases.rsvps) {
    console.log('[rsvp-summary] Notion RSVPs not configured — nothing to summarize');
    return { skipped: true };
  }

  const rows = await notion.queryDatabase(config.notion.databases.rsvps, {
    filter: { property: 'Week', rich_text: { equals: weekKey } },
  });
  if (!rows.length) {
    console.log(`[rsvp-summary] no RSVP rows for ${weekKey} — no invitations this week?`);
    return { skipped: true };
  }

  const summary = summarizeRsvps(rows);
  const bodies = rsvpHostSummary({
    confirmed: summary.confirmed,
    declined: summary.declined,
    pending: [...summary.maybe.map((n) => `${n} (maybe)`), ...summary.pending],
    dietary: summary.dietary,
  });

  await messenger.sendToContact(
    { name: config.owner.name, whatsapp: config.owner.whatsapp, sms: config.owner.sms },
    bodies
  );

  console.log(
    `[rsvp-summary] sent — ${summary.confirmed.length} confirmed, ${summary.declined.length} declined, ` +
      `${summary.maybe.length + summary.pending.length} open`
  );
  return summary;
}
