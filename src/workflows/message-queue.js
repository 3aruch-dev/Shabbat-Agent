/**
 * Reopen workflow — Saturday, Havdalah + 15 min (Phase 2).
 *
 * Self-gating: the cron fires every 15 minutes on Saturday evening;
 * the run proceeds only when havdalah+15 falls inside its window
 * (or with --force).
 *
 * Steps:
 *   1. Clear the Gmail vacation responder (belt-and-braces — its
 *      endTime already expired it)
 *   2. Deactivate the Away Status row recorded on Friday
 *   3. Process the Notion Message Queue: send every item with
 *      Status = Queued, staggered, marking Sent / Failed per item
 *      (at-least-once semantics — see PHASE2-DESIGN.md §3.3)
 *
 * (The built-in issue tracker needs no restore step — it never pushes
 * notifications, so nothing was muted.)
 */
import { isWithinWindow } from '../utils/time-helpers.js';
import { shabbatWindow } from '../utils/shabbat-guard.js';
import { prop, read } from '../api/notion.js';

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Deactivate the Away Status row recorded by Friday's shutdown run. */
async function closeAwayStatus(ctx) {
  const { config, notion } = ctx;
  if (!notion.configured || !config.notion.databases.awayStatus) {
    console.log('[message-queue] no Away Status DB — nothing to deactivate');
    return { deactivated: false };
  }
  const rows = await notion.queryDatabase(config.notion.databases.awayStatus, {
    filter: { property: 'Away Set?', checkbox: { equals: true } },
    sorts: [{ timestamp: 'created_time', direction: 'descending' }],
  });
  const latest = rows[0];
  if (!latest) {
    console.log('[message-queue] no active Away Status row');
    return { deactivated: false };
  }
  await notion.updatePage(latest.id, { 'Away Set?': prop.checkbox(false) });
  return { deactivated: true };
}

/** Send one queue item via its type-specific channel. */
async function sendItem(ctx, item) {
  const type = read.select(item, 'Type');
  const recipient = read.richText(item, 'Channel/Recipient');
  const content = read.richText(item, 'Content');

  if (type === 'Email') {
    const [to, ...subjectParts] = recipient.split('|').map((s) => s.trim());
    return ctx.gmail.sendEmail({
      to,
      subject: subjectParts.join(' | ') || 'Message from Baruch',
      body: content,
    });
  }
  if (type === 'WhatsApp') {
    return ctx.messenger.sendWhatsApp(recipient, content);
  }
  throw new Error(`unsupported queue item type "${type}" — send manually`);
}

export async function run(ctx, { force } = {}) {
  const { config, times, notion, gmail, messenger, now } = ctx;
  const windowMins = config.defaults.reminderWindowMins;
  const anchor = shabbatWindow(times).end; // havdalah + 15

  if (!force && !isWithinWindow(anchor, now, windowMins)) {
    console.log(
      `[message-queue] not due (anchor ${anchor.toISOString()} not in the next ${windowMins} min); use --force to override`
    );
    return { skipped: true };
  }

  // This job runs at the window boundary and is the one legitimate
  // post-Havdalah sender.
  messenger.allowDuringShabbat = true;

  // 1. Gmail unset (already expired via endTime; this is belt-and-braces)
  await gmail.clearVacation();

  // 2. Close the Away Status record
  await closeAwayStatus(ctx);

  // 3. Queue processing
  const queueDb = config.notion.databases.messageQueue;
  let items = [];
  if (notion.configured && queueDb) {
    items = await notion.queryDatabase(queueDb, {
      filter: { property: 'Status', select: { equals: 'Queued' } },
    });
  } else {
    console.log('[message-queue] no Message Queue DB configured — nothing to send');
  }

  const results = { sent: 0, failed: 0 };
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const title = read.richText(item, 'Content').slice(0, 60);
    try {
      // eslint-disable-next-line no-await-in-loop
      await sendItem(ctx, item);
      // eslint-disable-next-line no-await-in-loop
      await notion.updatePage(item.id, {
        Status: prop.select('Sent'),
        'Sent At': prop.date(new Date().toISOString()),
      });
      results.sent += 1;
      console.log(`[message-queue] sent: "${title}…"`);
    } catch (err) {
      // eslint-disable-next-line no-await-in-loop
      await notion.updatePage(item.id, {
        Status: prop.select('Failed'),
        Error: prop.richText(err.message.slice(0, 500)),
      });
      results.failed += 1;
      console.error(`[message-queue] FAILED: "${title}…" — ${err.message}`);
    }
    // Stagger sends (skipped in dry-run and after the last item)
    if (i < items.length - 1 && !config.dryRun) {
      // eslint-disable-next-line no-await-in-loop
      await (ctx.sleep || sleepMs)(config.defaults.queueStaggerMs);
    }
  }

  console.log(`[message-queue] done — ${results.sent} sent, ${results.failed} failed`);
  return results;
}
