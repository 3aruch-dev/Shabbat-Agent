/**
 * Notion database schemas and default templates.
 *
 * The schema mirrors config/notion-schema.json and spec.md §7.
 * DEFAULT_PREP_TASKS anchors are minutes relative to candle lighting
 * (negative = before).
 */

export const DEFAULT_PREP_TASKS = [
  { task: 'Review recipes & mise en place', category: 'Kitchen', anchor: -480, duration: 30, notes: 'Print or pull recipes' },
  { task: 'Shop for groceries', category: 'Kitchen', anchor: -360, duration: 60, notes: 'Use shopping list from Meal Plan' },
  { task: 'Prep vegetables', category: 'Kitchen', anchor: -240, duration: 60, notes: 'Chop, wash, store' },
  { task: 'Start cooking main dish', category: 'Kitchen', anchor: -180, duration: 120, notes: 'Follow recipe timing' },
  { task: 'Set table', category: 'Household', anchor: -120, duration: 30, notes: 'Candles, challah cover, kiddush cup' },
  { task: 'Shower / get ready', category: 'Personal', anchor: -90, duration: 30, notes: 'Be ready before candle lighting' },
  { task: 'Set phone to Do Not Disturb', category: 'Digital', anchor: -30, duration: 5, notes: 'Away statuses are automated in Phase 2' },
  { task: 'Light candles', category: 'Spiritual', anchor: -5, duration: 0, notes: 'Final checkpoint 🕯️' },
];

export const MENU_CATEGORIES = ['Appetizer', 'Main', 'Side', 'Dessert', 'Bread'];

export const DIETARY_TAGS = [
  'Vegetarian',
  'Vegan',
  'Gluten-Free',
  'Dairy-Free',
  'Nut-Free',
  'Kosher-Meat',
  'Kosher-Dairy',
  'Pareve',
];

/**
 * Tasks still relevant at a given moment: those whose anchor time
 * hasn't fully passed yet (anchor + duration is in the future).
 */
export function remainingTasks(tasks, candleLighting, now = new Date()) {
  const minutesToCandles = (candleLighting.getTime() - now.getTime()) / 60000;
  return tasks.filter((t) => t.anchor + (t.duration || 0) > -minutesToCandles);
}
