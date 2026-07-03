/**
 * Guest invitations workflow — Tuesday afternoon (or on demand).
 *
 * 1. Load guests from Notion (falls back to examples/sample-guests.json)
 * 2. Send each guest an invitation via their preferred channel
 * 3. Record Invitation + pending RSVP rows in Notion
 *
 * Pass --guests "Sarah,David" to invite a subset by name; otherwise
 * every guest with `Invite by default` checked (or all sample guests)
 * is invited.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prop, read } from '../api/notion.js';
import { guestInvitation, shabbatDateLabel } from '../utils/message-formatter.js';
import { isoDate } from '../utils/time-helpers.js';

/** Normalize a Notion guest page into the internal guest shape. */
export function guestFromNotionPage(page) {
  return {
    id: page.id,
    name: read.title(page, 'Name'),
    whatsapp: read.phone(page, 'WhatsApp') || read.phone(page, 'Contact'),
    sms: read.phone(page, 'SMS') || read.phone(page, 'Contact'),
    preferredChannel: read.select(page, 'Preferred Channel') || 'WhatsApp',
    dietary: read.multiSelect(page, 'Dietary Restrictions'),
    inviteByDefault: read.checkbox(page, 'Invite by default'),
  };
}

export async function loadGuests(ctx) {
  if (ctx.notion.configured && ctx.config.notion.databases.guests) {
    const pages = await ctx.notion.queryDatabase(ctx.config.notion.databases.guests);
    if (pages.length) return pages.map(guestFromNotionPage);
  }
  const samplePath = resolve(ctx.config.rootDir, 'examples/sample-guests.json');
  console.log('[guest-invitations] Notion guests unavailable — using examples/sample-guests.json');
  return JSON.parse(readFileSync(samplePath, 'utf8'));
}

export async function run(ctx, { guestNames, location } = {}) {
  const { config, times, messenger, notion } = ctx;
  const tz = config.location.timezone;
  const { date, time } = shabbatDateLabel(times.candleLighting, tz);

  const allGuests = await loadGuests(ctx);
  const invitees = guestNames?.length
    ? allGuests.filter((g) =>
        guestNames.some((n) => g.name.toLowerCase().includes(n.toLowerCase()))
      )
    : allGuests.filter((g) => g.inviteByDefault !== false);

  if (!invitees.length) {
    console.log('[guest-invitations] no matching guests to invite');
    return { invited: [] };
  }

  const contentSid = config.twilio.contentSidInvite;
  const invited = [];
  for (const guest of invitees) {
    const bodies = guestInvitation({
      guestName: guest.name,
      hostName: config.owner.name,
      date,
      time,
      location,
    });
    const prefersWhatsApp = (guest.preferredChannel || 'WhatsApp').toLowerCase() !== 'sms';
    if (contentSid && prefersWhatsApp && guest.whatsapp) {
      // Approved template with Yes/No/Maybe buttons (falls back to
      // plain text if the template send fails, e.g. sandbox)
      try {
        // eslint-disable-next-line no-await-in-loop
        await messenger.sendWhatsAppTemplate(guest.whatsapp, contentSid, {
          1: guest.name,
          2: date,
          3: time,
          4: location || 'our place',
        });
      } catch (err) {
        console.warn(`[guest-invitations] template send failed (${err.message}); using plain text`);
        // eslint-disable-next-line no-await-in-loop
        await messenger.sendToContact(guest, bodies);
      }
    } else {
      // eslint-disable-next-line no-await-in-loop
      await messenger.sendToContact(guest, bodies);
    }

    // Record a pending RSVP row
    // eslint-disable-next-line no-await-in-loop
    await notion.createPage(config.notion.databases.rsvps, {
      Guest: prop.title(guest.name),
      Week: prop.richText(`Shabbat ${isoDate(times.candleLighting, tz)}`),
      Status: prop.select('Invited'),
      ...(guest.id && !guest.id.startsWith('sample-')
        ? { 'Guest Relation': prop.relation([guest.id]) }
        : {}),
    });

    invited.push(guest.name);
    console.log(`[guest-invitations] invited ${guest.name} via ${guest.preferredChannel}`);
  }

  return { invited };
}
