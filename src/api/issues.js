/**
 * Built-in issue tracker — Notion-backed, fully independent of any
 * employer tooling.
 *
 * The tracker is a Notion database (`Issues`, see config/notion-schema.json)
 * with a CLI (`node src/index.js issues …`) and two agent touchpoints:
 *   - Friday shutdown snapshots the open issues into Away Status
 *     (what you're walking away from)
 *   - The Sunday digest reports issues created/updated during the
 *     Shabbat window, with P0/urgent items floated to the top
 *
 * Unlike a SaaS tracker there is nothing to mute on Friday: this
 * tracker never pushes notifications. Quiet by construction.
 */
import { prop, read } from './notion.js';

export const OPEN_STATUSES = ['Open', 'In Progress', 'Blocked'];
export const PRIORITIES = ['P0', 'P1', 'P2', 'P3'];

/** Normalize a Notion page into an issue object. */
export function issueFromPage(page) {
  return {
    id: page.id,
    title: read.title(page, 'Title'),
    status: read.select(page, 'Status') || 'Open',
    priority: read.select(page, 'Priority') || 'P2',
    labels: read.multiSelect(page, 'Labels'),
    notes: read.richText(page, 'Notes'),
    createdAt: page.created_time ? new Date(page.created_time) : null,
    updatedAt: page.last_edited_time ? new Date(page.last_edited_time) : null,
    url: page.url || '',
  };
}

export class IssuesTracker {
  /**
   * @param {import('./notion.js').NotionClient} notion
   * @param {string} databaseId  NOTION_DB_ISSUES
   */
  constructor(notion, databaseId) {
    this.notion = notion;
    this.databaseId = databaseId;
  }

  get configured() {
    return Boolean(this.notion.configured && this.databaseId);
  }

  /** All non-done issues, highest priority first. */
  async listOpen() {
    if (!this.configured) {
      console.log('[issues:NOT CONFIGURED] listOpen — returning []');
      return [];
    }
    const pages = await this.notion.queryDatabase(this.databaseId, {
      filter: {
        or: OPEN_STATUSES.map((s) => ({ property: 'Status', select: { equals: s } })),
      },
    });
    return pages
      .map(issueFromPage)
      .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
  }

  /** Create an issue. */
  async create(title, { priority = 'P2', labels = [], notes = '' } = {}) {
    if (!PRIORITIES.includes(priority)) {
      throw new Error(`priority must be one of ${PRIORITIES.join(', ')}`);
    }
    return this.notion.createPage(this.databaseId, {
      Title: prop.title(title),
      Status: prop.select('Open'),
      Priority: prop.select(priority),
      ...(labels.length ? { Labels: prop.multiSelect(labels) } : {}),
      ...(notes ? { Notes: prop.richText(notes) } : {}),
    });
  }

  /**
   * Mark the first open issue whose title matches `query`
   * (case-insensitive substring) as Done.
   */
  async complete(query) {
    const open = await this.listOpen();
    const match = open.find((i) => i.title.toLowerCase().includes(query.toLowerCase()));
    if (!match) {
      throw new Error(`no open issue matching "${query}"`);
    }
    await this.notion.updatePage(match.id, { Status: prop.select('Done') });
    return match;
  }

  /**
   * Issues created or edited since `since` — for the Sunday digest.
   * Each carries `isNew: true` when created inside the window.
   */
  async updatesSince(since) {
    if (!this.configured) {
      console.log('[issues:NOT CONFIGURED] updatesSince — returning []');
      return [];
    }
    const pages = await this.notion.queryDatabase(this.databaseId, {
      filter: {
        timestamp: 'last_edited_time',
        last_edited_time: { after: since.toISOString() },
      },
    });
    return pages.map((page) => ({
      ...issueFromPage(page),
      isNew: new Date(page.created_time) > since,
    }));
  }
}

/** Convenience: build the tracker from the app config + Notion client. */
export function createIssuesTracker(config, notion) {
  return new IssuesTracker(notion, config.notion.databases.issues);
}
