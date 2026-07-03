/**
 * Configuration loader.
 *
 * Reads environment variables, with optional .env file support (no
 * dependencies — a minimal parser). All workflows pull their settings
 * from getConfig().
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Parse a .env file into key/value pairs. Ignores comments and blanks. */
export function parseEnvFile(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

let envLoaded = false;

/** Load .env from repo root into process.env (existing vars win). */
export function loadEnv(path = resolve(ROOT, '.env')) {
  if (envLoaded) return;
  envLoaded = true;
  if (!existsSync(path)) return;
  const parsed = parseEnvFile(readFileSync(path, 'utf8'));
  for (const [k, v] of Object.entries(parsed)) {
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(String(value).toLowerCase());
}

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && value !== '' && value !== undefined ? n : fallback;
}

/** Build the full config object from the environment. */
export function getConfig(env = process.env) {
  loadEnv();
  return {
    dryRun: bool(env.DRY_RUN, false),
    location: {
      timezone: env.LOCATION_TIMEZONE || 'Asia/Jerusalem',
      latitude: num(env.LOCATION_LAT, 32.0853),
      longitude: num(env.LOCATION_LNG, 34.7818),
      candleLightingMins: num(env.CANDLE_LIGHTING_MINS, 18),
    },
    owner: {
      name: env.OWNER_NAME || 'Baruch',
      whatsapp: env.OWNER_WHATSAPP || '',
      sms: env.OWNER_SMS || '',
    },
    twilio: {
      accountSid: env.TWILIO_ACCOUNT_SID || '',
      authToken: env.TWILIO_AUTH_TOKEN || '',
      whatsappFrom: env.TWILIO_WHATSAPP_FROM || '',
      smsFrom: env.TWILIO_SMS_FROM || '',
      contentSidInvite: env.TWILIO_CONTENT_SID_INVITE || '',
    },
    notion: {
      apiKey: env.NOTION_API_KEY || '',
      databases: {
        recipes: env.NOTION_DB_RECIPES || '',
        mealPlans: env.NOTION_DB_MEAL_PLANS || '',
        guests: env.NOTION_DB_GUESTS || '',
        rsvps: env.NOTION_DB_RSVPS || '',
        invitations: env.NOTION_DB_INVITATIONS || '',
        prepTasks: env.NOTION_DB_PREP_TASKS || '',
        shabbatTimes: env.NOTION_DB_SHABBAT_TIMES || '',
        torahPortions: env.NOTION_DB_TORAH_PORTIONS || '',
        awayStatus: env.NOTION_DB_AWAY_STATUS || '',
        messageQueue: env.NOTION_DB_MESSAGE_QUEUE || '',
        digests: env.NOTION_DB_DIGESTS || '',
      },
    },
    gmail: {
      clientId: env.GMAIL_CLIENT_ID || '',
      clientSecret: env.GMAIL_CLIENT_SECRET || '',
      refreshToken: env.GMAIL_REFRESH_TOKEN || '',
    },
    linear: {
      apiKey: env.LINEAR_API_KEY || '',
    },
    defaults: {
      guestCount: num(env.DEFAULT_GUEST_COUNT, 2),
      reminderWindowMins: num(env.REMINDER_WINDOW_MINS, 15),
      queueStaggerMs: num(env.QUEUE_STAGGER_MS, 120000),
      digestMaxItems: num(env.DIGEST_MAX_ITEMS, 5),
    },
    rootDir: ROOT,
  };
}
