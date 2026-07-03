/**
 * Post-Shabbat digest — Sunday 08:30 Israel time (Phase 2).
 *
 * Collection window: [last Friday's candle lighting, now). Aggregates
 * unread Gmail + Linear updates, floats urgent items to the top,
 * stores the digest in Notion, and sends it via WhatsApp.
 *
 * Partial-failure policy (PHASE2-DESIGN.md §3.4): if a source fails,
 * the digest still goes out with that section marked failed — a
 * partial digest at 09:00 beats a perfect one at noon.
 */
import { fetchShabbatTimes } from '../api/hebcal.js';
import { prop } from '../api/notion.js';
import { lastFriday, formatDate, isoDate } from '../utils/time-helpers.js';
import { smsTruncate } from '../utils/message-formatter.js';

const URGENT_RE = /\b(urgent|asap|down|failed|failure|error|alert|critical|prod(uction)? issue)\b/i;

/** Pure: is this item urgent? Exported for tests. */
export function isUrgent(text = '') {
  return URGENT_RE.test(text);
}

/**
 * Pure: render the WhatsApp digest. Exported for tests.
 *
 * @param {object} opts
 * @param {array}  opts.emails   [{from, subject}]
 * @param {array}  opts.linearUpdates  [{identifier, title, state, lastComment}]
 * @param {string|null} opts.emailError / opts.linearError  section failure notes
 * @param {string} opts.weekLabel
 * @param {number} [opts.maxItems=5]  per section
 */
export function formatDigest({ emails = [], linearUpdates = [], emailError, linearError, weekLabel, maxItems = 5 }) {
  const lines = [`📋 *Shabbat Digest — ${weekLabel}*`, ''];

  const urgent = [
    ...emails.filter((e) => isUrgent(`${e.subject} ${e.from}`)).map((e) => `📧 ${e.subject}`),
    ...linearUpdates
      .filter((l) => isUrgent(`${l.title} ${l.lastComment?.body || ''}`))
      .map((l) => `⚙️ ${l.identifier}: ${l.title}`),
  ];
  if (urgent.length) {
    lines.push('*⚠️ Needs attention*', ...urgent.map((u) => `• ${u}`), '');
  }

  lines.push(`*📧 Email* (${emails.length} unread)`);
  if (emailError) {
    lines.push(`⚠️ Gmail fetch failed — check inbox manually (${emailError})`);
  } else if (!emails.length) {
    lines.push('• Nothing new 🎉');
  } else {
    for (const e of emails.slice(0, maxItems)) {
      const sender = e.from.replace(/<.*>/, '').trim() || e.from;
      lines.push(`• ${e.subject} — ${sender}`);
    }
    if (emails.length > maxItems) lines.push(`• …and ${emails.length - maxItems} more`);
  }

  lines.push('', `*⚙️ Linear* (${linearUpdates.length} updated)`);
  if (linearError) {
    lines.push(`⚠️ Linear fetch failed — check app manually (${linearError})`);
  } else if (!linearUpdates.length) {
    lines.push('• No updates');
  } else {
    for (const l of linearUpdates.slice(0, maxItems)) {
      const comment = l.lastComment ? ` — ${l.lastComment.author} commented` : '';
      lines.push(`• ${l.identifier}: ${l.title}${comment}`);
    }
    if (linearUpdates.length > maxItems) lines.push(`• …and ${linearUpdates.length - maxItems} more`);
  }

  lines.push('', 'Shavua Tov! 🌅');
  return lines.join('\n');
}

export async function run(ctx) {
  const { config, gmail, linear, notion, messenger, now } = ctx;
  const tz = config.location.timezone;

  // Last week's Shabbat window (ctx.times already points at NEXT Friday)
  const friday = lastFriday(now, tz);
  const lastTimes = await fetchShabbatTimes({
    latitude: config.location.latitude,
    longitude: config.location.longitude,
    timezone: tz,
    candleLightingMins: config.location.candleLightingMins,
    date: friday,
  });
  const since = lastTimes.candleLighting;
  const weekLabel = formatDate(since, tz);

  // Collect — each source independently, digest survives partial failure
  let emails = [];
  let emailError = null;
  try {
    emails = await gmail.listUnreadSince(since);
  } catch (err) {
    emailError = err.message;
    console.error(`[digest] Gmail fetch failed: ${err.message}`);
  }

  let linearUpdates = [];
  let linearError = null;
  try {
    linearUpdates = await linear.updatesSince(since);
  } catch (err) {
    linearError = err.message;
    console.error(`[digest] Linear fetch failed: ${err.message}`);
  }

  const digest = formatDigest({
    emails,
    linearUpdates,
    emailError,
    linearError,
    weekLabel,
    maxItems: config.defaults.digestMaxItems,
  });

  // Persist to Notion
  await notion.createPage(config.notion.databases.digests, {
    Week: prop.title(`Digest ${isoDate(since, tz)}`),
    'Emails Received': prop.number(emails.length),
    'Linear Updates': prop.number(linearUpdates.length),
    'Urgent Items Flagged?': prop.checkbox(digest.includes('Needs attention')),
    Content: prop.richText(digest.slice(0, 1900)),
  });

  // Send
  await messenger.sendToContact(
    { name: config.owner.name, whatsapp: config.owner.whatsapp, sms: config.owner.sms },
    {
      whatsapp: digest.slice(0, 1500),
      sms: smsTruncate(
        `Shabbat digest: ${emails.length} unread emails, ${linearUpdates.length} Linear updates. Full digest in Notion.`
      ),
    }
  );

  console.log(`[digest] sent — ${emails.length} emails, ${linearUpdates.length} Linear updates`);
  return { emails: emails.length, linearUpdates: linearUpdates.length, emailError, linearError };
}
