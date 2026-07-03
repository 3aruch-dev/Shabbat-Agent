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
 *   2. Snapshot the open issues in the built-in tracker — what you're
 *      walking away from; the Sunday digest picks up from here. (The
 *      tracker never pushes notifications, so there is nothing to mute.)
 *   3. Record everything in Notion `Away Status`
 */
import { addMinutes, isWithinWindow, formatDate, isoDate } from '../utils/time-helpers.js';
import { shabbatWindow } from '../utils/shabbat-guard.js';
import { prop } from '../api/notion.js';

export async function run(ctx, { force } = {}) {
  const { config, times, gmail, issues, notion, now } = ctx;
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

  // 2. Snapshot the open issues going into Shabbat
  const openIssues = await issues.listOpen();
  const snapshot = openIssues.map((i) => ({ id: i.id, title: i.title, priority: i.priority }));

  // 3. Away Status record
  const tz = config.location.timezone;
  await notion.createPage(config.notion.databases.awayStatus, {
    Week: prop.title(`Shabbat ${isoDate(times.candleLighting, tz)}`),
    'Away Set?': prop.checkbox(true),
    'Gmail Responder?': prop.checkbox(true),
    'Open Issues Count': prop.number(openIssues.length),
    'Open Issues Snapshot': prop.richText(JSON.stringify(snapshot).slice(0, 1900)),
    'Back Online Time': prop.date(window.end.toISOString()),
  });

  console.log(
    `[digital-shutdown] done — away until ${formatDate(window.end, tz)} (${openIssues.length} open issues going into Shabbat)`
  );
  return { openIssues: snapshot, backOnline: window.end };
}
