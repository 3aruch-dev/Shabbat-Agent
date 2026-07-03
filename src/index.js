#!/usr/bin/env node
/**
 * Shabbat Agent — CLI entry point.
 *
 * Usage:
 *   node src/index.js <workflow> [options]
 *
 * Workflows:
 *   meal-planning       Suggest a menu, build shopping list, notify owner
 *   prep-reminders      Send due Friday reminders (self-gating window)
 *   guest-invitations   Invite guests via WhatsApp/SMS
 *   rsvp                Simulate/handle an inbound RSVP (--from, --body)
 *   digital-shutdown    [Phase 2 stub] auto-away before candles
 *   message-queue       [Phase 2 stub] post-Havdalah queue processing
 *   digest              [Phase 2 stub] Sunday morning digest
 *   times               Print this week's Shabbat times and exit
 *
 * Options:
 *   --dry-run           Log messages/writes instead of sending (also DRY_RUN=true)
 *   --guests "A,B"      guest-invitations: invite by name
 *   --location "..."    guest-invitations: dinner location for the invite
 *   --guest-count N     meal-planning: number of guests
 *   --dietary "a,b"     meal-planning: dietary restrictions to honor
 *   --force <slot>      prep-reminders: send a slot now (noon, T-120, T-30, T-5)
 *   --from / --body     rsvp: simulate an inbound message
 */
import { pathToFileURL } from 'node:url';
import { buildContext } from './agent.js';
import { getConfig } from './config.js';
import { fetchShabbatTimes } from './api/hebcal.js';
import { createMessenger } from './api/twilio.js';
import { formatTime, formatDate, minutesUntil } from './utils/time-helpers.js';
import * as mealPlanning from './workflows/meal-planning.js';
import * as prepReminders from './workflows/prep-reminders.js';
import * as guestInvitations from './workflows/guest-invitations.js';
import * as rsvpHandler from './workflows/rsvp-handler.js';
import * as digitalShutdown from './workflows/digital-shutdown.js';
import * as messageQueue from './workflows/message-queue.js';
import * as digestGenerator from './workflows/digest-generator.js';
import * as rsvpSummary from './workflows/rsvp-summary.js';
import * as parshaSummary from './workflows/parsha-summary.js';
import * as analytics from './workflows/analytics.js';
import * as issuesCli from './workflows/issues.js';

const WORKFLOWS = {
  'meal-planning': mealPlanning,
  'prep-reminders': prepReminders,
  'guest-invitations': guestInvitations,
  rsvp: rsvpHandler,
  'rsvp-summary': rsvpSummary,
  parsha: parshaSummary,
  analytics,
  issues: issuesCli,
  'digital-shutdown': digitalShutdown,
  'message-queue': messageQueue,
  digest: digestGenerator,
};

export function parseArgs(argv) {
  const [workflow, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith('--')) {
      opts[key] = true;
    } else {
      opts[key] = next;
      i += 1;
    }
  }
  return { workflow, opts };
}

function printTimes(ctx) {
  const { times, config } = ctx;
  const tz = config.location.timezone;
  console.log(`🕯️  ${times.parsha ? times.parsha.name : 'Shabbat'}`);
  console.log(`   Candle lighting: ${formatDate(times.candleLighting, tz)} at ${formatTime(times.candleLighting, tz)}`);
  console.log(`   Havdalah:        ${formatDate(times.havdalah, tz)} at ${formatTime(times.havdalah, tz)}`);
  if (times.parsha?.torah) console.log(`   Torah:           ${times.parsha.torah}`);
  const mins = minutesUntil(times.candleLighting, ctx.now);
  if (mins > 0) console.log(`   (${Math.floor(mins / 60)}h ${mins % 60}m until candle lighting)`);
}

/**
 * Failure alert — deliberately independent of buildContext: if Hebcal
 * itself is down (a likely failure cause), the alert must still go out.
 * We try to arm the Shabbat guard, but proceed unguarded when we can't;
 * if the guard blocks the send, GitHub's failure email is the fallback.
 */
async function runAlert(opts) {
  const config = getConfig();
  if (opts['dry-run'] === true) config.dryRun = true;

  let times = null;
  try {
    times = await fetchShabbatTimes({
      latitude: config.location.latitude,
      longitude: config.location.longitude,
      timezone: config.location.timezone,
      candleLightingMins: config.location.candleLightingMins,
    });
  } catch {
    console.warn('[alert] Hebcal unavailable — sending without the Shabbat guard armed');
  }

  const msg = `⚠️ Shabbat Agent: ${typeof opts.message === 'string' ? opts.message : 'a scheduled workflow failed'}. Check GitHub Actions logs.`;
  const messenger = createMessenger(config, times);
  try {
    await messenger.sendToContact(
      { name: config.owner.name, whatsapp: config.owner.whatsapp, sms: config.owner.sms },
      { whatsapp: msg, sms: msg }
    );
    console.log('[alert] sent');
  } catch (err) {
    if (/Shabbat guard/.test(err.message)) {
      console.log('[alert] inside the Shabbat window — alert suppressed (GitHub failure email is the fallback)');
      return;
    }
    throw err;
  }
}

async function main() {
  const { workflow, opts } = parseArgs(process.argv.slice(2));

  if (!workflow || workflow === 'help' || opts.help) {
    console.log('Usage: node src/index.js <workflow> [--dry-run] [options]');
    console.log(`Workflows: ${[...Object.keys(WORKFLOWS), 'times', 'alert'].join(', ')}`);
    process.exit(workflow ? 0 : 1);
  }

  if (workflow === 'alert') return runAlert(opts);

  const dryRun = opts['dry-run'] === true || undefined;
  const ctx = await buildContext({ dryRun });

  if (ctx.config.dryRun) console.log('── DRY RUN — nothing will be sent ──');
  printTimes(ctx);
  console.log('');

  if (workflow === 'times') return;

  const mod = WORKFLOWS[workflow];
  if (!mod) {
    console.error(`Unknown workflow "${workflow}". Available: ${Object.keys(WORKFLOWS).join(', ')}`);
    process.exit(1);
  }

  await mod.run(ctx, {
    guestNames: typeof opts.guests === 'string' ? opts.guests.split(',').map((s) => s.trim()) : undefined,
    location: typeof opts.location === 'string' ? opts.location : undefined,
    guestCount: opts['guest-count'] ? Number(opts['guest-count']) : undefined,
    dietary: typeof opts.dietary === 'string' ? opts.dietary.split(',').map((s) => s.trim()) : [],
    force: opts.force, // prep-reminders: slot name; shutdown/queue: boolean
    from: typeof opts.from === 'string' ? opts.from : undefined,
    body: typeof opts.body === 'string' ? opts.body : undefined,
    add: typeof opts.add === 'string' ? opts.add : undefined,
    done: typeof opts.done === 'string' ? opts.done : undefined,
    priority: typeof opts.priority === 'string' ? opts.priority : undefined,
    labels: typeof opts.labels === 'string' ? opts.labels.split(',').map((s) => s.trim()) : undefined,
    notes: typeof opts.notes === 'string' ? opts.notes : undefined,
  });
}

// Only run when executed directly (not when imported by tests)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`[shabbat-agent] fatal: ${err.message}`);
    process.exit(1);
  });
}
