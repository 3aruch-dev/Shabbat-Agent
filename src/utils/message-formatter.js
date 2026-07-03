/**
 * WhatsApp/SMS message templates for every Phase 1 workflow.
 *
 * WhatsApp supports *bold*, _italic_, emoji and multiline text.
 * SMS is plain text, hard-capped at 160 chars (single segment).
 */
import { formatTime, formatDate } from './time-helpers.js';

const SMS_LIMIT = 160;

/** Truncate to a single SMS segment, adding an ellipsis when cut. */
export function smsTruncate(body, limit = SMS_LIMIT) {
  const flat = body.replace(/\s*\n\s*/g, ' ').trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1).trimEnd()}…`;
}

/* ── Meal planning ──────────────────────────────────────────── */

export function mealPlanPrompt({ parsha, weekLabel }) {
  const parshaLine = parsha ? `This week: ${parsha.name} (${weekLabel})` : `Week of ${weekLabel}`;
  return {
    whatsapp: [
      '🍽️ *Time to plan Shabbat dinner!*',
      '',
      parshaLine,
      '',
      'How many guests? (reply with number)',
      'Any dietary needs? (e.g., veg, nut allergy)',
      '',
      'Or just say "Surprise me!" 😊',
    ].join('\n'),
    sms: 'Shabbat dinner planning! How many guests? Any dietary restrictions? Reply: [number] + notes',
  };
}

export function mealPlanSummary({ menu, guestCount, shoppingList, candleLighting, timezone }) {
  const lines = ['🍽️ *This week\'s Shabbat menu*', ''];
  for (const [category, recipe] of Object.entries(menu)) {
    if (recipe) lines.push(`*${category}*: ${recipe.name}`);
  }
  lines.push('', `👥 Guests: ${guestCount}`);
  if (candleLighting) {
    lines.push(`🕯️ Candles: ${formatTime(candleLighting, timezone)}`);
  }
  if (shoppingList?.length) {
    lines.push('', '*🛒 Shopping list*');
    for (const item of shoppingList) {
      lines.push(`• ${item.quantity ? `${item.quantity} ${item.unit || ''} ` : ''}${item.name}`.trimEnd());
    }
  }
  const menuFlat = Object.values(menu).filter(Boolean).map((r) => r.name).join(', ');
  return {
    whatsapp: lines.join('\n'),
    sms: `Shabbat menu: ${menuFlat}. ${guestCount} guests. Shopping list in Notion.`,
  };
}

/* ── Guest invitations ──────────────────────────────────────── */

export function guestInvitation({ guestName, hostName, date, time, location }) {
  return {
    whatsapp: [
      `Hi ${guestName}! 👋`,
      '',
      `${hostName} invites you to *Shabbat dinner* 🕯️`,
      '',
      `📅 *${date} at ${time}*`,
      ...(location ? [`📍 ${location}`] : []),
      '',
      'Will you join us?',
      '✅ Yes',
      '❌ No',
      '🤔 Maybe',
      '',
      'Any dietary restrictions or allergies? Just reply!',
    ].join('\n'),
    sms: `Hi ${guestName}! ${hostName} invites you to Shabbat ${date} at ${time}. RSVP? Any dietary needs? Reply yes/no/restrictions`,
  };
}

/* ── Prep reminders ─────────────────────────────────────────── */

export function prepReminder({ slot, tasks, candleLighting, timezone }) {
  const candleTime = formatTime(candleLighting, timezone);
  const taskLines = tasks.map((t) => `⬜ ${t.task}${t.duration ? ` (${t.duration} min)` : ''}`);

  const headers = {
    noon: '📋 *Shabbat Prep: countdown begins*',
    'T-120': '⚡ *Prep mode: 2 hours to candles*',
    'T-30': '🕯️ *30 minutes to candle lighting*',
    'T-5': '🕯️ *Candles in 5 minutes*',
  };
  const footers = {
    noon: `*Candles at ${candleTime}.* You've got this! 🕯️`,
    'T-120': `Turn off work notifications. Cook now. Candles at ${candleTime}.`,
    'T-30': `Light candles at ${candleTime}.`,
    'T-5': 'See you after Havdalah. Shabbat Shalom! ✨',
  };

  const body = [headers[slot] || headers.noon, ''];
  if (slot !== 'T-5' && taskLines.length) {
    body.push('Your checklist:', ...taskLines, '');
  }
  body.push(footers[slot] || footers.noon);

  const smsBySlot = {
    noon: `Shabbat prep begins! ${tasks.length} tasks left. Candles at ${candleTime}.`,
    'T-120': `Shabbat in 2 hours! ${tasks.length} tasks left. Candles at ${candleTime}. Final countdown!`,
    'T-30': `30 min to Shabbat. Candles at ${candleTime}.`,
    'T-5': 'Candles in 5 min. Shabbat Shalom!',
  };

  return { whatsapp: body.join('\n'), sms: smsBySlot[slot] || smsBySlot.noon };
}

/* ── RSVP confirmations ─────────────────────────────────────── */

export function rsvpConfirmation({ guestName, status, date }) {
  const bodies = {
    Confirmed: `Wonderful, ${guestName}! 🎉 See you ${date}. Shabbat Shalom!`,
    Declined: `No worries, ${guestName} — we'll miss you! Another week soon. 🙂`,
    Maybe: `Thanks ${guestName}! Let us know by Thursday if you can. 🤞`,
  };
  const body = bodies[status] || `Thanks for the reply, ${guestName}!`;
  return { whatsapp: body, sms: body };
}

/* ── RSVP summary for the host ──────────────────────────────── */

export function rsvpHostSummary({ confirmed, declined, pending, dietary }) {
  const lines = [
    '📊 *RSVP summary*',
    '',
    `✅ Confirmed: ${confirmed.length}${confirmed.length ? ` — ${confirmed.join(', ')}` : ''}`,
    `❌ Declined: ${declined.length}${declined.length ? ` — ${declined.join(', ')}` : ''}`,
    `⏳ No response: ${pending.length}${pending.length ? ` — ${pending.join(', ')}` : ''}`,
  ];
  if (dietary?.length) {
    lines.push('', `🥗 Dietary: ${dietary.join(', ')}`);
  }
  return {
    whatsapp: lines.join('\n'),
    sms: `RSVPs: ${confirmed.length} yes, ${declined.length} no, ${pending.length} pending.${dietary?.length ? ` Dietary: ${dietary.join(', ')}` : ''}`,
  };
}

/* ── Shared helpers ─────────────────────────────────────────── */

export function shabbatDateLabel(candleLighting, timezone) {
  return {
    date: formatDate(candleLighting, timezone),
    time: formatTime(candleLighting, timezone),
  };
}
