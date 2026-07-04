import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { propertyPayload, databasePayload } from '../../scripts/setup-notion.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../');
const SCHEMA = JSON.parse(readFileSync(resolve(ROOT, 'config/notion-schema.json'), 'utf8'));

test('propertyPayload maps every simple type', () => {
  assert.deepEqual(propertyPayload('title'), { title: {} });
  assert.deepEqual(propertyPayload('rich_text'), { rich_text: {} });
  assert.deepEqual(propertyPayload('number'), { number: {} });
  assert.deepEqual(propertyPayload('checkbox'), { checkbox: {} });
  assert.deepEqual(propertyPayload({ type: 'select', options: ['A', 'B'] }), {
    select: { options: [{ name: 'A' }, { name: 'B' }] },
  });
  assert.deepEqual(propertyPayload({ type: 'multi_select' }), { multi_select: {} });
  assert.equal(propertyPayload({ type: 'relation', target: 'Guests' }), null);
  assert.throws(() => propertyPayload('nonsense'), /unsupported property type/);
});

test('every database in the schema converts without error', () => {
  for (const [name, dbDef] of Object.entries(SCHEMA.databases)) {
    const { properties, relations } = databasePayload(dbDef);
    // Exactly one title property per database
    const titles = Object.values(properties).filter((p) => 'title' in p);
    assert.equal(titles.length, 1, `${name} must have exactly one title property`);
    // All relations reference databases that exist in the schema
    for (const rel of relations) {
      assert.ok(SCHEMA.databases[rel.target], `${name}.${rel.name} targets unknown db "${rel.target}"`);
    }
  }
});

test('schema covers every env var the config expects', () => {
  const envVars = Object.values(SCHEMA.databases).map((d) => d.envVar).sort();
  assert.deepEqual(envVars, [
    'NOTION_DB_AWAY_STATUS', 'NOTION_DB_DIGESTS', 'NOTION_DB_GUESTS',
    'NOTION_DB_INVITATIONS', 'NOTION_DB_ISSUES', 'NOTION_DB_MEAL_PLANS',
    'NOTION_DB_MESSAGE_QUEUE', 'NOTION_DB_PREP_TASKS', 'NOTION_DB_RECIPES',
    'NOTION_DB_RSVPS', 'NOTION_DB_SHABBAT_TIMES', 'NOTION_DB_TORAH_PORTIONS',
  ]);
});
