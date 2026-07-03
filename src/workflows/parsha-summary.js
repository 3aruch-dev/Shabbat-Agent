/**
 * Parsha summary workflow — Friday 14:00 Israel time (Phase 3).
 *
 * Sends the week's Torah portion with a theme and table discussion
 * prompts. Content comes from data/parshiot.json (all 54 portions,
 * offline and deterministic); the parsha name and Torah reference come
 * from Hebcal. Double portions (e.g. Matot-Masei) merge both entries.
 * A Sefaria link is built from the Torah reference.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prop } from '../api/notion.js';
import { isoDate, formatDate } from '../utils/time-helpers.js';

const DATA_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../data/parshiot.json');

let cache = null;
function loadParshiot() {
  if (!cache) {
    const raw = JSON.parse(readFileSync(DATA_PATH, 'utf8'));
    delete raw.$comment;
    cache = raw;
  }
  return cache;
}

/** Common variant transliterations → canonical dataset keys. */
const ALIASES = {
  mattot: 'matot',
  naso: 'nasso',
  shelach: 'shlach',
  shelachlecha: 'shlach',
  behaaloscha: 'behaalotcha',
  behaalotecha: 'behaalotcha',
  chukas: 'chukat',
  breishit: 'bereshit',
  bereishit: 'bereshit',
  haazina: 'haazinu',
  vezothabracha: 'vezothaberakhah',
  vzothaberachah: 'vezothaberakhah',
};

/** Normalize a parsha name for lookup: lowercase, letters only. */
export function normalizeParshaName(name) {
  const key = name
    .replace(/^parashat\s+/i, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z]/g, '');
  return ALIASES[key] || key;
}

/**
 * Look up one or two (double portion) entries for a Hebcal parsha name.
 * Returns { entries, missing } — missing lists unmatched segments.
 */
export function lookupParsha(hebcalName, data = loadParshiot()) {
  const stripped = hebcalName.replace(/^parashat\s+/i, '');
  const segments = stripped.split(/[-–—]/).map((s) => s.trim()).filter(Boolean);

  // Try the full name first (covers single parshiot containing hyphens,
  // e.g. Lech-Lecha), then fall back to per-segment lookup for doubles.
  const whole = data[normalizeParshaName(stripped)];
  if (whole) return { entries: [whole], missing: [] };

  const entries = [];
  const missing = [];
  for (const seg of segments) {
    const entry = data[normalizeParshaName(seg)];
    if (entry) entries.push(entry);
    else missing.push(seg);
  }
  return { entries, missing };
}

/** Sefaria link for a Torah reference like "Numbers 30:2-36:13". */
export function sefariaLink(torahRef) {
  if (!torahRef) return 'https://www.sefaria.org';
  return `https://www.sefaria.org/${encodeURIComponent(torahRef.replace(/ /g, '.').replace(/:/g, '.'))}`;
}

/**
 * Pure: render the parsha message. For double portions, takes the
 * theme of each and alternates prompts (max 4 total).
 */
export function formatParshaMessage({ parsha, entries, weekLabel }) {
  const title = parsha.name.replace(/^Parashat\s+/i, '');
  const hebrew = parsha.hebrew || entries.map((e) => e.hebrew).join('־');
  const lines = [`🕯️ *${title}*${hebrew ? ` · ${hebrew}` : ''} — ${weekLabel}`, ''];

  if (parsha.torah) lines.push(`*Portion*: ${parsha.torah}`, '');

  for (const entry of entries) {
    lines.push(`*Theme${entries.length > 1 ? ` — ${entry.name}` : ''}*: ${entry.theme}`, '');
  }

  const prompts = [];
  if (entries.length === 1) {
    prompts.push(...entries[0].prompts);
  } else {
    // Alternate between the two portions, cap at 4
    const [a, b] = entries;
    for (let i = 0; i < 2; i += 1) {
      if (a?.prompts[i]) prompts.push(a.prompts[i]);
      if (b?.prompts[i]) prompts.push(b.prompts[i]);
    }
  }
  if (prompts.length) {
    lines.push('*For your table* 📖');
    prompts.slice(0, 4).forEach((p, i) => lines.push(`${i + 1}. ${p}`));
    lines.push('');
  }

  if (parsha.torah) lines.push(`Read more: ${sefariaLink(parsha.torah)}`);
  lines.push('', 'Shabbat Shalom! 🕯️');
  return lines.join('\n');
}

export async function run(ctx) {
  const { config, times, notion, messenger } = ctx;
  const tz = config.location.timezone;

  if (!times.parsha) {
    console.log('[parsha-summary] no parsha this week (holiday reading) — skipping');
    return { skipped: true };
  }

  const { entries, missing } = lookupParsha(times.parsha.name);
  if (missing.length) {
    console.warn(`[parsha-summary] no local entry for: ${missing.join(', ')}`);
  }
  if (!entries.length) {
    console.log('[parsha-summary] nothing to send — dataset has no match');
    return { skipped: true, missing };
  }

  const weekLabel = formatDate(times.candleLighting, tz);
  const message = formatParshaMessage({ parsha: times.parsha, entries, weekLabel });

  await notion.createPage(config.notion.databases.torahPortions, {
    Week: prop.title(`Parsha ${isoDate(times.candleLighting, tz)}`),
    'Parsha Name': prop.richText(times.parsha.name),
    'Torah Reference': prop.richText(times.parsha.torah || ''),
    'Theme Summary': prop.richText(entries.map((e) => e.theme).join('\n\n').slice(0, 1900)),
    'Discussion Prompts': prop.richText(entries.flatMap((e) => e.prompts).join('\n').slice(0, 1900)),
    'Source Links': prop.url(sefariaLink(times.parsha.torah)),
  });

  await messenger.sendToContact(
    { name: config.owner.name, whatsapp: config.owner.whatsapp, sms: config.owner.sms },
    {
      whatsapp: message,
      sms: `${times.parsha.name} this week. Theme & discussion prompts in Notion: ${sefariaLink(times.parsha.torah)}`,
    }
  );

  console.log(`[parsha-summary] sent — ${times.parsha.name} (${entries.length} entr${entries.length > 1 ? 'ies' : 'y'})`);
  return { parsha: times.parsha.name, prompts: entries.flatMap((e) => e.prompts).length };
}
