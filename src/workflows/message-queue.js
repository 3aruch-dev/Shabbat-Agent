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
 *   2. Restore Linear: remove the Shabbat label from the exact issue
 *      IDs recorded Friday in Away Status
 *   3. Process the Notion Message Queue: send every item with
 *      Status = Queued, staggered, marking Sent / Failed per item
 *      (at-least-once semantics — see PHASE2-DESIGN.md §3.3)
 */
import { isWithinWindow } from '../utils/time-helpers.js';
import { shabbatWindow } from '../utils/shabbat-guard.js';
import { prop, read } from '../api/notion.js';

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Restore Linear state recorded by Friday's shutdown run. */
async function restoreLinear(ctx) {
  const { config, notion, linear } = ctx;
  if (!notion.configured || !config.notion.databases.awayStatus) {
    console.log('[message-queue] no Away Status DB — skipping Linear restore');
    return { restored: 0 };
  }
  const rows = await notion.queryDatabase(config.notion.databases.awayStatus, {
    filter: { property: 'Away Set?', checkbox: { equals: true } },
    sorts: [{ timestamp: 'created_time', direction: 'descending' }],
  });
  const latest = rows[0];
  if (!latest) {
    console.log('[message-queue] no active Away Status row — nothing to restore');
    return { restored: 0 };
  }
  let payload = { issueIds: [], labelId: null };
  try {
    payload = JSON.parse(read.richText(latest, 'Linear Issue IDs') || '{}');
  } catch {
    console.warn('[message-queue] could not parse Linear Issue IDs — skipping restore');
  }
  if (payload.issueIds?.length && payload.labelId) {
    await ctx.linear.restoreAfterShabbat(payload.issueIds, payload.labelId);
  }
  await notion.updatePage(latest.id, {
    'Away Set?': prop.checkbox(false),
    'Linear Blocked?': prop.checkbox(false),
  });
  return { restored: payload.issueIds?.length || 0 };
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

  // 2. Linear restore
  const { restored } = await restoreLinear(ctx);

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

  console.log(
    `[message-queue] done — ${results.sent} sent, ${results.failed} failed, ${restored} Linear issues restored`
  );
  return { ...results, restored };
}
