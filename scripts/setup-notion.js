#!/usr/bin/env node
/**
 * One-command Notion bootstrap — creates and seeds every database.
 *
 * ⚠️ Run this against your PERSONAL Notion workspace, not an employer
 * one. This project is deliberately independent of employer tooling.
 *
 * Prerequisites (5 minutes, once):
 *   1. In your personal Notion: create an integration at
 *      https://www.notion.so/my-integrations → copy the secret
 *   2. Create an empty page (e.g. "Shabbat Agent") and connect the
 *      integration to it (••• → Connections → your integration)
 *   3. Copy the page ID from its URL (32-hex segment)
 *
 * Then:
 *   NOTION_API_KEY=secret_xxx NOTION_PARENT_PAGE_ID=xxxx node scripts/setup-notion.js
 *   (or put both in .env and just run the script)
 *
 * Creates all 11 databases from config/notion-schema.json (in
 * dependency order so relations resolve), seeds the sample recipes,
 * guests, and prep tasks, and prints a ready-to-paste .env block.
 * Idempotent-ish: refuses to run if the parent page already contains
 * a child database, to avoid duplicates.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEnv } from '../src/config.js';
import { DEFAULT_PREP_TASKS } from '../src/utils/notion-templates.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOTION_API = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';

/* ── Schema → Notion API property payloads (pure, tested) ───── */

export function propertyPayload(def) {
  const type = typeof def === 'string' ? def : def.type;
  const options = typeof def === 'object' && def.options ? def.options.map((name) => ({ name })) : undefined;
  switch (type) {
    case 'title': return { title: {} };
    case 'rich_text': return { rich_text: {} };
    case 'number': return { number: {} };
    case 'checkbox': return { checkbox: {} };
    case 'date': return { date: {} };
    case 'url': return { url: {} };
    case 'phone_number': return { phone_number: {} };
    case 'select': return { select: options ? { options } : {} };
    case 'multi_select': return { multi_select: options ? { options } : {} };
    case 'relation': return null; // resolved in a second pass (needs target db id)
    default: throw new Error(`unsupported property type "${type}"`);
  }
}

/** Build the full properties payload; returns {properties, relations}. */
export function databasePayload(dbDef) {
  const properties = {};
  const relations = [];
  for (const [name, def] of Object.entries(dbDef.properties)) {
    const payload = propertyPayload(def);
    if (payload === null) {
      relations.push({ name, target: def.target });
    } else {
      properties[name] = payload;
    }
  }
  return { properties, relations };
}

/* ── Notion REST helpers ────────────────────────────────────── */

async function notionRequest(apiKey, path, method, body) {
  const res = await fetch(`${NOTION_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Notion ${method} ${path} → ${res.status}: ${data.message || JSON.stringify(data)}`);
  }
  return data;
}

const rt = (text) => ({ rich_text: [{ text: { content: String(text) } }] });
const title = (text) => ({ title: [{ text: { content: String(text) } }] });

/* ── Main ───────────────────────────────────────────────────── */

async function main() {
  loadEnv();
  const apiKey = process.env.NOTION_API_KEY;
  const parentPageId = process.env.NOTION_PARENT_PAGE_ID;
  if (!apiKey || !parentPageId) {
    console.error('Set NOTION_API_KEY and NOTION_PARENT_PAGE_ID (see header comment). Aborting.');
    process.exit(1);
  }

  // Guard against duplicate runs
  const children = await notionRequest(apiKey, `/blocks/${parentPageId}/children?page_size=10`, 'GET');
  if (children.results?.some((b) => b.type === 'child_database')) {
    console.error('Parent page already contains a database — refusing to create duplicates.');
    console.error('Use a fresh page, or delete the existing databases first.');
    process.exit(1);
  }

  const schema = JSON.parse(readFileSync(resolve(ROOT, 'config/notion-schema.json'), 'utf8'));
  const dbIds = {}; // name → database id

  // Creation order: Guests first so relations can resolve
  const names = Object.keys(schema.databases).sort(
    (a, b) => (a === 'Guests' ? -1 : b === 'Guests' ? 1 : 0)
  );

  const pendingRelations = [];
  for (const name of names) {
    const dbDef = schema.databases[name];
    const { properties, relations } = databasePayload(dbDef);
    const db = await notionRequest(apiKey, '/databases', 'POST', {
      parent: { type: 'page_id', page_id: parentPageId },
      title: [{ text: { content: name } }],
      properties,
    });
    dbIds[name] = db.id;
    pendingRelations.push(...relations.map((r) => ({ ...r, dbName: name })));
    console.log(`✓ created ${name} (${db.id})`);
  }

  // Second pass: add relation properties now that targets exist
  for (const rel of pendingRelations) {
    if (!dbIds[rel.target]) {
      console.warn(`  ⚠ skipping relation ${rel.dbName}.${rel.name} — unknown target ${rel.target}`);
      continue;
    }
    await notionRequest(apiKey, `/databases/${dbIds[rel.dbName]}`, 'PATCH', {
      properties: {
        [rel.name]: {
          relation: { database_id: dbIds[rel.target], single_property: {} },
        },
      },
    });
    console.log(`✓ relation ${rel.dbName}.${rel.name} → ${rel.target}`);
  }

  // ── Seed data ──────────────────────────────────────────────
  const recipes = JSON.parse(readFileSync(resolve(ROOT, 'examples/sample-recipes.json'), 'utf8'));
  for (const r of recipes) {
    await notionRequest(apiKey, '/pages', 'POST', {
      parent: { database_id: dbIds.Recipes },
      properties: {
        'Recipe Name': title(r.name),
        Category: { select: { name: r.category } },
        'Dietary Tags': { multi_select: r.dietaryTags.map((t) => ({ name: t })) },
        'Prep Time (min)': { number: r.prepTime },
        'Cook Time (min)': { number: r.cookTime },
        Yield: { number: r.yield ?? null },
        Ingredients: rt(JSON.stringify(r.ingredients)),
        ...(r.notes ? { Notes: rt(r.notes) } : {}),
      },
    });
  }
  console.log(`✓ seeded ${recipes.length} recipes`);

  const guests = JSON.parse(readFileSync(resolve(ROOT, 'examples/sample-guests.json'), 'utf8'));
  for (const g of guests) {
    await notionRequest(apiKey, '/pages', 'POST', {
      parent: { database_id: dbIds.Guests },
      properties: {
        Name: title(`${g.name} (sample)`),
        ...(g.whatsapp ? { WhatsApp: { phone_number: g.whatsapp } } : {}),
        ...(g.sms ? { SMS: { phone_number: g.sms } } : {}),
        'Preferred Channel': { select: { name: g.preferredChannel } },
        ...(g.dietary?.length ? { 'Dietary Restrictions': { multi_select: g.dietary.map((t) => ({ name: t })) } } : {}),
        'Invite by default': { checkbox: false }, // samples: never auto-invite
      },
    });
  }
  console.log(`✓ seeded ${guests.length} sample guests (Invite by default = off)`);

  for (const t of DEFAULT_PREP_TASKS) {
    await notionRequest(apiKey, '/pages', 'POST', {
      parent: { database_id: dbIds['Prep Tasks'] },
      properties: {
        Task: title(t.task),
        Category: { select: { name: t.category } },
        'Anchor Time': { number: t.anchor },
        'Duration (min)': { number: t.duration },
        ...(t.notes ? { Notes: rt(t.notes) } : {}),
        Status: { select: { name: 'Open' } },
      },
    });
  }
  console.log(`✓ seeded ${DEFAULT_PREP_TASKS.length} prep task templates`);

  await notionRequest(apiKey, '/pages', 'POST', {
    parent: { database_id: dbIds.Issues },
    properties: {
      Title: title('Welcome — track anything here (CLI: node src/index.js issues)'),
      Status: { select: { name: 'Open' } },
      Priority: { select: { name: 'P3' } },
    },
  });
  console.log('✓ seeded welcome issue');

  // ── Print the env block ────────────────────────────────────
  console.log('\n── Paste into .env and GitHub Actions secrets ──────────\n');
  for (const [name, def] of Object.entries(schema.databases)) {
    console.log(`${def.envVar}=${dbIds[name].replace(/-/g, '')}`);
  }
  console.log('\nDone. All databases live under your parent page.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`[setup-notion] fatal: ${err.message}`);
    process.exit(1);
  });
}
