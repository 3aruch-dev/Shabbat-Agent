/**
 * Prep reminders workflow — Friday, self-gating.
 *
 * The GitHub Actions cron fires every REMINDER_WINDOW_MINS minutes on
 * Friday. Each run computes the reminder schedule anchored to today's
 * candle-lighting time and sends only reminders whose anchor falls
 * inside [now, now + window). This makes the job stateless and
 * idempotent: no reminder fires twice, none is skipped.
 *
 * Slots: Friday 12:00 local, T-120, T-30, T-5 (relative to candles).
 */
import { computeReminderSchedule, isWithinWindow } from '../utils/time-helpers.js';
import { prepReminder } from '../utils/message-formatter.js';
import { DEFAULT_PREP_TASKS, remainingTasks } from '../utils/notion-templates.js';
import { shabbatWindow } from '../utils/shabbat-guard.js';

/**
 * Which reminders are due in this run's window? Pure — unit-tested.
 * @returns {Array<{id, label, at}>}
 */
export function dueReminders(candleLighting, timezone, now, windowMins) {
  return computeReminderSchedule(candleLighting, timezone).filter((r) =>
    isWithinWindow(r.at, now, windowMins)
  );
}

export async function run(ctx, { force } = {}) {
  const { config, times, messenger, now } = ctx;
  const tz = config.location.timezone;
  const windowMins = config.defaults.reminderWindowMins;

  let due = dueReminders(times.candleLighting, tz, now, windowMins);
  if (force) {
    // --force <slot>: send a specific slot immediately (for testing)
    const all = computeReminderSchedule(times.candleLighting, tz);
    due = all.filter((r) => r.id === force);
    if (!due.length) {
      throw new Error(`Unknown reminder slot "${force}" (use: noon, T-120, T-30, T-5)`);
    }
  }

  if (!due.length) {
    console.log(
      `[prep-reminders] no reminders due in the next ${windowMins} min (candles: ${times.candleLighting.toISOString()})`
    );
    return { sent: [] };
  }

  const tasks = remainingTasks(DEFAULT_PREP_TASKS, times.candleLighting, now);
  const sent = [];
  for (const reminder of due) {
    const bodies = prepReminder({
      slot: reminder.id,
      tasks,
      candleLighting: times.candleLighting,
      timezone: tz,
    });
    // eslint-disable-next-line no-await-in-loop
    await messenger.sendToContact(
      { name: config.owner.name, whatsapp: config.owner.whatsapp, sms: config.owner.sms },
      bodies
    );
    sent.push(reminder.id);
    console.log(`[prep-reminders] sent "${reminder.id}" (${reminder.label})`);
  }

  // Set-early design (PHASE2-DESIGN.md §3.1): the noon run also sets the
  // Gmail vacation window for tonight. Google enforces the window
  // server-side, so this is safe hours ahead — and it means a late or
  // failed shutdown run can no longer cost us the auto-responder.
  // Best-effort: a Gmail hiccup must not break the reminder itself.
  if (sent.includes('noon') && ctx.gmail) {
    try {
      const window = shabbatWindow(times);
      await ctx.gmail.setVacation({ start: window.start, end: window.end });
    } catch (err) {
      console.error(`[prep-reminders] Gmail set-early failed (shutdown run will retry): ${err.message}`);
    }
  }

  return { sent };
}
