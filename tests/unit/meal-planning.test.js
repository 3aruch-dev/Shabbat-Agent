import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { suggestMenu, aggregateIngredients } from '../../src/workflows/meal-planning.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../');
const RECIPES = JSON.parse(readFileSync(resolve(ROOT, 'examples/sample-recipes.json'), 'utf8'));

test('suggestMenu fills every category from sample recipes', () => {
  const menu = suggestMenu(RECIPES, { random: () => 0 });
  for (const category of ['Appetizer', 'Main', 'Side', 'Dessert', 'Bread']) {
    assert.ok(menu[category], `expected a ${category}`);
    assert.equal(menu[category].category, category);
  }
});

test('suggestMenu honors dietary restrictions', () => {
  const menu = suggestMenu(RECIPES, { dietary: ['Vegan'], random: () => 0 });
  for (const recipe of Object.values(menu)) {
    if (recipe) assert.ok(recipe.dietaryTags.includes('Vegan'), `${recipe.name} must be Vegan`);
  }
  // No vegan bread or babka in samples → those slots may be null
  assert.equal(menu.Bread, null);
});

test('suggestMenu returns null for impossible constraints instead of throwing', () => {
  const menu = suggestMenu(RECIPES, { dietary: ['Vegan', 'Kosher-Meat'] });
  assert.ok(Object.values(menu).every((r) => r === null));
});

test('aggregateIngredients merges duplicate name+unit pairs', () => {
  const list = aggregateIngredients([
    { ingredients: [{ name: 'Olive oil', quantity: 2, unit: 'tbsp' }, { name: 'Garlic', quantity: 2, unit: 'cloves' }] },
    { ingredients: [{ name: 'olive oil', quantity: 3, unit: 'tbsp' }] },
  ]);
  const oil = list.find((i) => i.name.toLowerCase() === 'olive oil');
  assert.equal(oil.quantity, 5);
  assert.equal(list.length, 2);
});

test('aggregateIngredients keeps different units separate and sorts by name', () => {
  const list = aggregateIngredients([
    { ingredients: [{ name: 'Sugar', quantity: 100, unit: 'g' }] },
    { ingredients: [{ name: 'Sugar', quantity: 2, unit: 'tbsp' }, { name: 'Apples', quantity: 3, unit: 'whole' }] },
  ]);
  assert.equal(list.filter((i) => i.name === 'Sugar').length, 2);
  assert.equal(list[0].name, 'Apples');
});

test('aggregateIngredients tolerates recipes without ingredients', () => {
  assert.deepEqual(aggregateIngredients([{}, { ingredients: [] }, null]), []);
});
