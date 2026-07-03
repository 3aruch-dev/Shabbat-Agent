/**
 * Meal planning workflow — Tuesday 10:00 (Asia/Jerusalem).
 *
 * 1. Fetch this week's Shabbat times + parsha (Hebcal)
 * 2. Load recipes from Notion (falls back to examples/sample-recipes.json)
 * 3. Suggest a menu honoring dietary restrictions
 * 4. Aggregate a shopping list
 * 5. Create the Meal Plan entry in Notion
 * 6. Send the plan prompt + suggested menu to the owner via WhatsApp
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prop, read } from '../api/notion.js';
import { mealPlanPrompt, mealPlanSummary } from '../utils/message-formatter.js';
import { MENU_CATEGORIES } from '../utils/notion-templates.js';
import { isoDate, formatDate } from '../utils/time-helpers.js';

/**
 * Pick one recipe per category, honoring dietary restrictions.
 * A recipe qualifies when it carries every required dietary tag.
 * Pure function — unit-tested.
 *
 * @param {Array<{name, category, dietaryTags, prepTime, ingredients}>} recipes
 * @param {{dietary?: string[], random?: () => number}} opts
 * @returns {Record<string, object|null>} category → recipe (or null)
 */
export function suggestMenu(recipes, { dietary = [], random = Math.random } = {}) {
  const menu = {};
  for (const category of MENU_CATEGORIES) {
    const candidates = recipes.filter(
      (r) =>
        r.category === category &&
        dietary.every((tag) => (r.dietaryTags || []).includes(tag))
    );
    menu[category] = candidates.length
      ? candidates[Math.floor(random() * candidates.length)]
      : null;
  }
  return menu;
}

/**
 * Merge ingredients across the chosen recipes, summing quantities for
 * identical name+unit pairs. Pure function — unit-tested.
 */
export function aggregateIngredients(menuRecipes) {
  const byKey = new Map();
  for (const recipe of menuRecipes) {
    for (const ing of recipe?.ingredients || []) {
      const key = `${ing.name.toLowerCase()}|${(ing.unit || '').toLowerCase()}`;
      const existing = byKey.get(key);
      if (existing && typeof existing.quantity === 'number' && typeof ing.quantity === 'number') {
        existing.quantity += ing.quantity;
      } else if (!existing) {
        byKey.set(key, { ...ing });
      }
    }
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Normalize a Notion recipe page into the internal recipe shape. */
export function recipeFromNotionPage(page) {
  let ingredients = [];
  const raw = read.richText(page, 'Ingredients');
  if (raw) {
    try {
      ingredients = JSON.parse(raw);
    } catch {
      // Plain-text ingredients: one per line, no quantities
      ingredients = raw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((name) => ({ name }));
    }
  }
  return {
    id: page.id,
    name: read.title(page, 'Recipe Name'),
    category: read.select(page, 'Category'),
    dietaryTags: read.multiSelect(page, 'Dietary Tags'),
    prepTime: read.number(page, 'Prep Time (min)'),
    cookTime: read.number(page, 'Cook Time (min)'),
    yield: read.number(page, 'Yield'),
    ingredients,
  };
}

/** Load recipes from Notion, or sample data when Notion isn't configured. */
export async function loadRecipes(ctx) {
  if (ctx.notion.configured && ctx.config.notion.databases.recipes) {
    const pages = await ctx.notion.queryDatabase(ctx.config.notion.databases.recipes);
    if (pages.length) return pages.map(recipeFromNotionPage);
  }
  const samplePath = resolve(ctx.config.rootDir, 'examples/sample-recipes.json');
  console.log('[meal-planning] Notion recipes unavailable — using examples/sample-recipes.json');
  return JSON.parse(readFileSync(samplePath, 'utf8'));
}

export async function run(ctx, { guestCount, dietary = [] } = {}) {
  const { config, times, messenger, notion } = ctx;
  const tz = config.location.timezone;
  const guests = guestCount ?? config.defaults.guestCount;

  const recipes = await loadRecipes(ctx);
  const menu = suggestMenu(recipes, { dietary });
  const shoppingList = aggregateIngredients(Object.values(menu).filter(Boolean));

  // Record the meal plan in Notion
  const weekLabel = `Week of ${formatDate(times.candleLighting, tz)}`;
  await notion.createPage(config.notion.databases.mealPlans, {
    Week: prop.title(weekLabel),
    'Guest Count': prop.number(guests),
    ...(dietary.length ? { 'Dietary Restrictions': prop.multiSelect(dietary) } : {}),
    Status: prop.select('Draft'),
    'Shopping List': prop.richText(
      shoppingList.map((i) => `${i.quantity ? `${i.quantity} ${i.unit || ''} ` : ''}${i.name}`.trim()).join('\n') || '—'
    ),
    Date: prop.date(isoDate(times.candleLighting, tz)),
  });

  // Send prompt + suggested menu to the owner
  const prompt = mealPlanPrompt({ parsha: times.parsha, weekLabel });
  const summary = mealPlanSummary({
    menu,
    guestCount: guests,
    shoppingList,
    candleLighting: times.candleLighting,
    timezone: tz,
  });

  await messenger.sendToContact(
    { name: config.owner.name, whatsapp: config.owner.whatsapp, sms: config.owner.sms },
    {
      whatsapp: `${prompt.whatsapp}\n\n———\n\nHere's a suggestion to start:\n\n${summary.whatsapp}`,
      sms: summary.sms,
    }
  );

  console.log(`[meal-planning] done — menu suggested for ${weekLabel} (${guests} guests)`);
  return { menu, shoppingList, weekLabel };
}
