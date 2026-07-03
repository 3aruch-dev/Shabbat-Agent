/**
 * Post-Shabbat digest — Sunday 08:30 Israel time (Phase 2).
 *
 * Collection window: [last Friday's candle lighting, now). Aggregates
 * unread Gmail + built-in tracker updates, floats urgent items to the
 * top, stores the digest in Notion, and sends it via WhatsApp.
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
 * @param {array}  opts.issueUpdates  [{title, status, priority, labels, isNew}]
 * @param {string|null} opts.emailError / opts.issuesError  section failure notes
 * @param {string} opts.weekLabel
 * @param {number} [opts.maxItems=5]  per section
 */
export function formatDigest({ emails = [], issueUpdates = [], emailError, issuesError, weekLabel, maxItems = 5 }) {
  const lines = [`📋 *Shabbat Digest — ${weekLabel}*`, ''];

  const urgent = [
    ...emails.filter((e) => isUrgent(`${e.subject} ${e.from}`)).map((e) => `📧 ${e.subject}`),
    ...issueUpdates
      .filter((i) => i.priority === 'P0' || isUrgent(`${i.title} ${(i.labels || []).join(' ')}`))
      .map((i) => `🎯 [${i.priority}] ${i.title}`),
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

  lines.push('', `*🎯 Issues* (${issueUpdates.length} updated)`);
  if (issuesError) {
    lines.push(`⚠️ Tracker fetch failed — check Notion manually (${issuesError})`);
  } else if (!issueUpdates.length) {
    lines.push('• No updates');
  } else {
    for (const i of issueUpdates.slice(0, maxItems)) {
      lines.push(`• [${i.priority}] ${i.title} — ${i.status}${i.isNew ? ' (new)' : ''}`);
    }
    if (issueUpdates.length > maxItems) lines.push(`• …and ${issueUpdates.length - maxItems} more`);
  }

  lines.push('', 'Shavua Tov! 🌅');
  return lines.join('\n');
}

export async function run(ctx) {
  const { config, gmail, issues, notion, messenger, now } = ctx;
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

  let issueUpdates = [];
  let issuesError = null;
  try {
    issueUpdates = await issues.updatesSince(since);
  } catch (err) {
    issuesError = err.message;
    console.error(`[digest] tracker fetch failed: ${err.message}`);
  }

  const digest = formatDigest({
    emails,
    issueUpdates,
    emailError,
    issuesError,
    weekLabel,
    maxItems: config.defaults.digestMaxItems,
  });

  // Persist to Notion
  await notion.createPage(config.notion.databases.digests, {
    Week: prop.title(`Digest ${isoDate(since, tz)}`),
    'Emails Received': prop.number(emails.length),
    'Issue Updates': prop.number(issueUpdates.length),
    'Urgent Items Flagged?': prop.checkbox(digest.includes('Needs attention')),
    Content: prop.richText(digest.slice(0, 1900)),
  });

  // Send
  await messenger.sendToContact(
    { name: config.owner.name, whatsapp: config.owner.whatsapp, sms: config.owner.sms },
    {
      whatsapp: digest.slice(0, 1500),
      sms: smsTruncate(
        `Shabbat digest: ${emails.length} unread emails, ${issueUpdates.length} issue updates. Full digest in Notion.`
      ),
    }
  );

  console.log(`[digest] sent — ${emails.length} emails, ${issueUpdates.length} issue updates`);
  return { emails: emails.length, issueUpdates: issueUpdates.length, emailError, issuesError };
}
