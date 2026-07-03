/**
 * Digital shutdown workflow — Friday, candle lighting − 2h (Phase 2).
 *
 * Self-gating like prep-reminders: the cron fires every 15 minutes on
 * Friday; the run proceeds only when candles−120 falls inside its
 * window (or with --force).
 *
 * Steps:
 *   1. Set Gmail vacation window [candles, havdalah+15] — idempotent;
 *      also set at Friday noon by prep-reminders (set-early design)
 *   2. Label my open Linear issues "Shabbat"
 *   3. Record everything in Notion `Away Status` (incl. the exact
 *      Linear issue IDs, so Saturday's restore replays the inverse)
 */
import { addMinutes, isWithinWindow, formatDate, isoDate } from '../utils/time-helpers.js';
import { shabbatWindow } from '../utils/shabbat-guard.js';
import { prop } from '../api/notion.js';

export async function run(ctx, { force } = {}) {
  const { config, times, gmail, linear, notion, now } = ctx;
  const windowMins = config.defaults.reminderWindowMins;
  const anchor = addMinutes(times.candleLighting, -120);

  if (!force && !isWithinWindow(anchor, now, windowMins)) {
    console.log(
      `[digital-shutdown] not due (anchor ${anchor.toISOString()} not in the next ${windowMins} min); use --force to override`
    );
    return { skipped: true };
  }

  const window = shabbatWindow(times);
  if (times.isYomTov) {
    console.log(
      `[digital-shutdown] ⚠️ Chag week (${times.holidays.map((h) => h.title).join(', ')}) — ` +
        `window ${window.start.toISOString()} → ${window.end.toISOString()}; verify times manually`
    );
  }

  // 1. Gmail vacation responder — Google enforces the window server-side
  await gmail.setVacation({ start: window.start, end: window.end });

  // 2. Linear labeling
  const { issueIds, labelId } = await linear.blockForShabbat();

  // 3. Away Status record (also the data Saturday's restore reads back)
  const tz = config.location.timezone;
  await notion.createPage(config.notion.databases.awayStatus, {
    Week: prop.title(`Shabbat ${isoDate(times.candleLighting, tz)}`),
    'Away Set?': prop.checkbox(true),
    'Gmail Responder?': prop.checkbox(true),
    'Linear Blocked?': prop.checkbox(issueIds.length > 0),
    'Linear Issue IDs': prop.richText(JSON.stringify({ issueIds, labelId })),
    'Back Online Time': prop.date(window.end.toISOString()),
  });

  console.log(
    `[digital-shutdown] done — away until ${formatDate(window.end, tz)} (${issueIds.length} Linear issues labeled)`
  );
  return { issueIds, labelId, backOnline: window.end };
}
