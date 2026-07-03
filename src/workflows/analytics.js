/**
 * Analytics workflow — monthly (Phase 3).
 *
 * Aggregates RSVPs and meal plans from Notion into a short WhatsApp
 * report: hosting cadence, guest attendance leaders, response rates,
 * and the dietary mix to cook for.
 */
import { read } from '../api/notion.js';

/**
 * Pure: fold RSVP + meal-plan rows into stats. Exported for tests.
 */
export function computeStats(rsvpRows = [], mealPlanRows = []) {
  const byGuest = new Map();
  let confirmed = 0;
  let declined = 0;
  let unanswered = 0;
  const dietary = new Map();

  for (const row of rsvpRows) {
    const guest = read.title(row, 'Guest');
    const status = read.select(row, 'Status');
    if (status === 'Confirmed') {
      confirmed += 1;
      byGuest.set(guest, (byGuest.get(guest) || 0) + 1);
      for (const tag of read.multiSelect(row, 'Dietary Restrictions')) {
        dietary.set(tag, (dietary.get(tag) || 0) + 1);
      }
    } else if (status === 'Declined') {
      declined += 1;
    } else {
      unanswered += 1;
    }
  }

  const invites = rsvpRows.length;
  const answered = confirmed + declined;
  const weeks = new Set(rsvpRows.map((r) => read.richText(r, 'Week')).filter(Boolean));

  return {
    invites,
    confirmed,
    declined,
    unanswered,
    responseRate: invites ? Math.round((answered / invites) * 100) : 0,
    weeksWithGuests: weeks.size,
    mealPlans: mealPlanRows.length,
    topGuests: [...byGuest.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count })),
    dietaryMix: [...dietary.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count })),
  };
}

/** Pure: render the report. Exported for tests. */
export function formatReport(stats) {
  const lines = ['📈 *Shabbat Agent — hosting report*', ''];
  lines.push(`🍽️ Meal plans created: ${stats.mealPlans}`);
  lines.push(`🕯️ Weeks with guests: ${stats.weeksWithGuests}`);
  lines.push(
    `📬 Invitations: ${stats.invites} (✅ ${stats.confirmed} · ❌ ${stats.declined} · ⏳ ${stats.unanswered}, ${stats.responseRate}% answered)`
  );
  if (stats.topGuests.length) {
    lines.push('', '*Most frequent guests*');
    for (const g of stats.topGuests) lines.push(`• ${g.name} — ${g.count}×`);
  }
  if (stats.dietaryMix.length) {
    lines.push('', `🥗 Dietary mix: ${stats.dietaryMix.map((d) => `${d.tag} (${d.count})`).join(', ')}`);
  }
  return lines.join('\n');
}

export async function run(ctx) {
  const { config, notion, messenger } = ctx;

  if (!notion.configured) {
    console.log('[analytics] Notion not configured — nothing to report');
    return { skipped: true };
  }

  const [rsvps, mealPlans] = await Promise.all([
    notion.queryDatabase(config.notion.databases.rsvps),
    notion.queryDatabase(config.notion.databases.mealPlans),
  ]);

  const stats = computeStats(rsvps, mealPlans);
  const report = formatReport(stats);

  await messenger.sendToContact(
    { name: config.owner.name, whatsapp: config.owner.whatsapp, sms: config.owner.sms },
    {
      whatsapp: report,
      sms: `Hosting report: ${stats.mealPlans} meal plans, ${stats.confirmed} confirmed guests across ${stats.weeksWithGuests} weeks. Details in WhatsApp/Notion.`,
    }
  );

  console.log(`[analytics] sent — ${stats.invites} invites across ${stats.weeksWithGuests} weeks`);
  return stats;
}
