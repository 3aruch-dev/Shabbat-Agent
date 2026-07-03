/**
 * RSVP handler — parse inbound WhatsApp/SMS replies and update Notion.
 *
 * The Twilio webhook (see docs/WEBHOOK-HANDLERS.md) forwards inbound
 * messages here. parseRsvp() is a pure function: given the message
 * body it extracts RSVP status, dietary restrictions, headcount, and
 * what the guest is bringing. English + Hebrew keywords supported.
 */
import { prop, read } from '../api/notion.js';
import { rsvpConfirmation, shabbatDateLabel } from '../utils/message-formatter.js';

const YES_WORDS = ['yes', 'yep', 'yeah', 'sure', 'coming', 'confirm', 'count me in', "i'm in", 'im in', 'כן', 'בטח', 'מגיע', 'מגיעה', 'נגיע'];
const NO_WORDS = ['no', 'nope', 'not coming', "can't", 'cannot', 'cant make it', 'decline', 'sorry', 'לא', 'לא אגיע', 'לא נגיע', 'מצטער', 'מצטערת'];
const MAYBE_WORDS = ['maybe', 'perhaps', 'not sure', 'possibly', 'might', 'אולי', 'לא בטוח', 'לא בטוחה'];

const DIETARY_PATTERNS = [
  { tag: 'Vegetarian', re: /\bveg(etarian)?\b|צמחוני/i },
  { tag: 'Vegan', re: /\bvegan\b|טבעוני/i },
  { tag: 'Gluten-Free', re: /gluten[\s-]?free|celiac|בלי גלוטן|צליאק/i },
  { tag: 'Dairy-Free', re: /dairy[\s-]?free|lactose|בלי חלב|לקטוז/i },
  { tag: 'Nut-Free', re: /nut[\s-]?(free|allerg)|allergic to nuts|אלרגי.* לאגוזים|בלי אגוזים/i },
  { tag: 'Kosher-Meat', re: /\bmeat only\b|בשרי/i },
  { tag: 'Pescatarian', re: /pescatarian|fish only/i },
];

const BRINGING_RE = /(?:i(?:'|’)?ll bring|bringing|i can bring|אביא)\s+([^.!\n]+)/i;
const HEADCOUNT_RE = /(?:we(?:'|’)?re|we are|party of|\+)\s*(\d+)|(\d+)\s*(?:people|of us|guests|אנשים)/i;

/**
 * Parse an inbound RSVP message body.
 * @returns {{status: 'Confirmed'|'Declined'|'Maybe'|'Unknown', dietary: string[], bringing: string|null, headcount: number|null, raw: string}}
 */
export function parseRsvp(body = '') {
  const text = body.toLowerCase().trim();

  const hasAny = (words) => words.some((w) => text.includes(w));
  let status = 'Unknown';
  // Order matters: "not sure" contains "sure"; check maybe/no before yes.
  if (hasAny(MAYBE_WORDS)) status = 'Maybe';
  else if (hasAny(NO_WORDS)) status = 'Declined';
  else if (hasAny(YES_WORDS)) status = 'Confirmed';

  const dietary = DIETARY_PATTERNS.filter((p) => p.re.test(body)).map((p) => p.tag);

  const bringingMatch = body.match(BRINGING_RE);
  const bringing = bringingMatch ? bringingMatch[1].trim() : null;

  const headMatch = body.match(HEADCOUNT_RE);
  const headcount = headMatch ? Number(headMatch[1] || headMatch[2]) : null;

  return { status, dietary, bringing, headcount, raw: body };
}

/**
 * Handle an inbound Twilio message: parse it, update the matching RSVP
 * row in Notion, and send a confirmation back to the guest.
 *
 * @param {object} ctx  agent context
 * @param {{From: string, Body: string}} inbound  Twilio webhook params
 */
/** Interactive-button payloads (Twilio Content API quick replies). */
const BUTTON_STATUS = {
  rsvp_yes: 'Confirmed',
  rsvp_no: 'Declined',
  rsvp_maybe: 'Maybe',
};

export async function handleInbound(ctx, inbound) {
  const { config, times, messenger, notion } = ctx;
  const from = (inbound.From || '').replace(/^whatsapp:/, '');
  const parsed = parseRsvp(inbound.Body || '');

  // Fast path: a button tap is authoritative for status; free text in
  // the same message (dietary notes etc.) still parses above.
  const buttonStatus =
    BUTTON_STATUS[inbound.ButtonPayload] ||
    BUTTON_STATUS[`rsvp_${(inbound.ButtonText || '').replace(/[^a-z]/gi, '').toLowerCase()}`];
  if (buttonStatus) parsed.status = buttonStatus;

  console.log(`[rsvp] ${from}: status=${parsed.status} dietary=[${parsed.dietary}] headcount=${parsed.headcount ?? '-'}`);

  // Find the guest by phone number
  let guestName = from;
  let rsvpPageId = null;
  if (notion.configured && config.notion.databases.guests) {
    const guests = await notion.queryDatabase(config.notion.databases.guests);
    const guest = guests.find((g) => {
      const numbers = [read.phone(g, 'WhatsApp'), read.phone(g, 'SMS'), read.phone(g, 'Contact')];
      return numbers.some((n) => n && n.replace(/\D/g, '').endsWith(from.replace(/\D/g, '').slice(-9)));
    });
    if (guest) guestName = read.title(guest, 'Name');

    // Find their open RSVP row for this week
    const rsvps = await notion.queryDatabase(config.notion.databases.rsvps);
    const match = rsvps.find(
      (r) => read.title(r, 'Guest') === guestName && read.select(r, 'Status') === 'Invited'
    );
    if (match) rsvpPageId = match.id;
  }

  // Update (or log) the RSVP record
  const properties = {
    Status: prop.select(parsed.status === 'Unknown' ? 'Invited' : parsed.status),
    ...(parsed.dietary.length ? { 'Dietary Restrictions': prop.multiSelect(parsed.dietary) } : {}),
    ...(parsed.bringing ? { Bringing: prop.richText(parsed.bringing) } : {}),
    Notes: prop.richText(parsed.raw.slice(0, 500)),
  };
  if (rsvpPageId) {
    await notion.updatePage(rsvpPageId, properties);
  } else {
    await notion.createPage(config.notion.databases.rsvps, {
      Guest: prop.title(guestName),
      ...properties,
    });
  }

  // Confirm back to the guest (skip when we couldn't classify)
  if (parsed.status !== 'Unknown') {
    const { date } = shabbatDateLabel(times.candleLighting, config.location.timezone);
    const bodies = rsvpConfirmation({ guestName, status: parsed.status, date });
    await messenger.sendToContact({ name: guestName, whatsapp: from, sms: from }, bodies);
  }

  return { guestName, ...parsed };
}

/** CLI entry: simulate an inbound message with --from and --body. */
export async function run(ctx, { from, body } = {}) {
  if (!body) {
    console.log('[rsvp] usage: node src/index.js rsvp --from "+972..." --body "Yes, I\'m vegetarian"');
    return { skipped: true };
  }
  return handleInbound(ctx, { From: from || 'unknown', Body: body });
}
