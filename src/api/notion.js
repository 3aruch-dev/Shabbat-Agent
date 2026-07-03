/**
 * Notion REST client — thin wrapper over the Notion API via fetch.
 *
 * Reads pass through even in dry-run (they're harmless); writes are
 * logged instead of executed in dry-run mode. When no API key is set,
 * reads return empty results so workflows can fall back to local
 * sample data.
 */

import { retryingFetch } from '../utils/retry.js';

const NOTION_API = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';

export class NotionClient {
  /**
   * @param {{apiKey: string, dryRun?: boolean}} cfg
   * @param {function} [fetchImpl]
   */
  constructor(cfg, fetchImpl = fetch) {
    this.apiKey = cfg.apiKey;
    this.dryRun = Boolean(cfg.dryRun);
    this.fetchImpl = retryingFetch(fetchImpl, cfg.retry);
  }

  get configured() {
    return Boolean(this.apiKey);
  }

  async #request(path, method = 'GET', body) {
    const res = await this.fetchImpl(`${NOTION_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Notion-Version': NOTION_VERSION,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(`Notion error ${res.status}: ${data.message || JSON.stringify(data)}`);
    }
    return data;
  }

  /** Query a database. Returns all pages (auto-paginates). */
  async queryDatabase(databaseId, { filter, sorts } = {}) {
    if (!this.configured || !databaseId) return [];
    const results = [];
    let cursor;
    do {
      const body = { page_size: 100 };
      if (filter) body.filter = filter;
      if (sorts) body.sorts = sorts;
      if (cursor) body.start_cursor = cursor;
      // eslint-disable-next-line no-await-in-loop
      const data = await this.#request(`/databases/${databaseId}/query`, 'POST', body);
      results.push(...data.results);
      cursor = data.has_more ? data.next_cursor : undefined;
    } while (cursor);
    return results;
  }

  /** Create a page in a database. Logged (not executed) in dry-run. */
  async createPage(databaseId, properties, children) {
    if (this.dryRun || !this.configured || !databaseId) {
      const mode = this.dryRun ? 'DRY RUN' : 'NOT CONFIGURED';
      console.log(`[notion:${mode}] createPage in ${databaseId || '(no db id)'}:`);
      console.log(`  ${JSON.stringify(properties)}`);
      return { id: 'DRY_RUN', dryRun: true };
    }
    const body = { parent: { database_id: databaseId }, properties };
    if (children) body.children = children;
    return this.#request('/pages', 'POST', body);
  }

  /** Update a page's properties. Logged (not executed) in dry-run. */
  async updatePage(pageId, properties) {
    if (this.dryRun || !this.configured) {
      const mode = this.dryRun ? 'DRY RUN' : 'NOT CONFIGURED';
      console.log(`[notion:${mode}] updatePage ${pageId}: ${JSON.stringify(properties)}`);
      return { id: pageId, dryRun: true };
    }
    return this.#request(`/pages/${pageId}`, 'PATCH', { properties });
  }
}

/* ── Property builders (for writes) ─────────────────────────── */

export const prop = {
  title: (text) => ({ title: [{ text: { content: String(text) } }] }),
  richText: (text) => ({ rich_text: [{ text: { content: String(text) } }] }),
  select: (name) => ({ select: { name } }),
  multiSelect: (names) => ({ multi_select: names.map((name) => ({ name })) }),
  number: (n) => ({ number: n }),
  checkbox: (v) => ({ checkbox: Boolean(v) }),
  date: (startIso, endIso) => ({ date: { start: startIso, ...(endIso ? { end: endIso } : {}) } }),
  relation: (ids) => ({ relation: ids.map((id) => ({ id })) }),
  phone: (v) => ({ phone_number: String(v) }),
  url: (v) => ({ url: String(v) }),
};

/* ── Property extractors (for reads) ────────────────────────── */

export const read = {
  title: (page, key) =>
    (page.properties?.[key]?.title || []).map((t) => t.plain_text).join(''),
  richText: (page, key) =>
    (page.properties?.[key]?.rich_text || []).map((t) => t.plain_text).join(''),
  select: (page, key) => page.properties?.[key]?.select?.name || '',
  multiSelect: (page, key) =>
    (page.properties?.[key]?.multi_select || []).map((s) => s.name),
  number: (page, key) => page.properties?.[key]?.number ?? null,
  checkbox: (page, key) => Boolean(page.properties?.[key]?.checkbox),
  date: (page, key) => page.properties?.[key]?.date?.start || null,
  phone: (page, key) => page.properties?.[key]?.phone_number || '',
  url: (page, key) => page.properties?.[key]?.url || '',
  relationIds: (page, key) =>
    (page.properties?.[key]?.relation || []).map((r) => r.id),
};

/** Convenience: build a NotionClient from the app config. */
export function createNotionClient(config) {
  return new NotionClient({ apiKey: config.notion.apiKey, dryRun: config.dryRun });
}
