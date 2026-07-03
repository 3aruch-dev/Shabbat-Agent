/**
 * Linear client — Shabbat blocking and digest reads (Phase 2).
 *
 * GraphQL over fetch, personal API key auth. Friday: label my open
 * issues "Shabbat" and record their IDs (the exact set is stored in
 * Notion Away Status so Saturday's restore replays the exact inverse,
 * immune to weekend changes). Muting notifications for the label
 * itself is a one-time manual Linear preference — see SETUP.md.
 *
 * Dry-run: mutations are logged, not executed. Reads pass through.
 */
import { retryingFetch } from '../utils/retry.js';

const LINEAR_API = 'https://api.linear.app/graphql';
export const SHABBAT_LABEL = 'Shabbat';

export class LinearClient {
  /** @param {{apiKey, dryRun?, retry?}} cfg */
  constructor(cfg, fetchImpl = fetch) {
    this.apiKey = cfg.apiKey;
    this.dryRun = Boolean(cfg.dryRun);
    this.fetchImpl = retryingFetch(fetchImpl, cfg.retry);
  }

  get configured() {
    return Boolean(this.apiKey);
  }

  #skip(action) {
    const mode = this.dryRun ? 'DRY RUN' : 'NOT CONFIGURED';
    console.log(`[linear:${mode}] ${action}`);
    return { skipped: true, dryRun: this.dryRun };
  }

  async gql(query, variables = {}) {
    const res = await this.fetchImpl(LINEAR_API, {
      method: 'POST',
      headers: {
        Authorization: this.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    });
    const data = await res.json();
    if (!res.ok || data.errors?.length) {
      const msg = data.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
      throw new Error(`Linear API error: ${msg}`);
    }
    return data.data;
  }

  /** My assigned, non-completed issues. */
  async myOpenIssues() {
    if (!this.configured) {
      console.log('[linear:NOT CONFIGURED] myOpenIssues — returning []');
      return [];
    }
    const data = await this.gql(`
      query {
        viewer {
          assignedIssues(
            first: 50
            filter: { state: { type: { nin: ["completed", "canceled"] } } }
          ) { nodes { id identifier title } }
        }
      }`);
    return data.viewer.assignedIssues.nodes;
  }

  /** Find or create the Shabbat label; returns its id. */
  async ensureShabbatLabel() {
    if (this.dryRun || !this.configured) {
      this.#skip(`ensureShabbatLabel "${SHABBAT_LABEL}"`);
      return 'DRY_RUN_LABEL_ID';
    }
    const found = await this.gql(
      `query($name: String!) {
        issueLabels(filter: { name: { eq: $name } }) { nodes { id } }
      }`,
      { name: SHABBAT_LABEL }
    );
    const existing = found.issueLabels.nodes[0];
    if (existing) return existing.id;

    const created = await this.gql(
      `mutation($name: String!) {
        issueLabelCreate(input: { name: $name, color: "#5e6ad2" }) {
          issueLabel { id }
        }
      }`,
      { name: SHABBAT_LABEL }
    );
    return created.issueLabelCreate.issueLabel.id;
  }

  async addLabel(issueId, labelId) {
    if (this.dryRun || !this.configured) return this.#skip(`addLabel ${SHABBAT_LABEL} → ${issueId}`);
    return this.gql(
      `mutation($issueId: String!, $labelId: String!) {
        issueAddLabel(id: $issueId, labelId: $labelId) { success }
      }`,
      { issueId, labelId }
    );
  }

  async removeLabel(issueId, labelId) {
    if (this.dryRun || !this.configured) return this.#skip(`removeLabel ${SHABBAT_LABEL} ← ${issueId}`);
    return this.gql(
      `mutation($issueId: String!, $labelId: String!) {
        issueRemoveLabel(id: $issueId, labelId: $labelId) { success }
      }`,
      { issueId, labelId }
    );
  }

  /**
   * Friday orchestration: label all my open issues.
   * @returns {{issueIds: string[], labelId: string, issues: array}}
   */
  async blockForShabbat() {
    const issues = await this.myOpenIssues();
    const labelId = await this.ensureShabbatLabel();
    for (const issue of issues) {
      // eslint-disable-next-line no-await-in-loop
      await this.addLabel(issue.id, labelId);
    }
    console.log(`[linear] labeled ${issues.length} issue(s) "${SHABBAT_LABEL}"`);
    return { issueIds: issues.map((i) => i.id), labelId, issues };
  }

  /** Saturday orchestration: exact inverse of Friday's labeling. */
  async restoreAfterShabbat(issueIds, labelId) {
    for (const id of issueIds) {
      // eslint-disable-next-line no-await-in-loop
      await this.removeLabel(id, labelId);
    }
    console.log(`[linear] removed "${SHABBAT_LABEL}" from ${issueIds.length} issue(s)`);
    return { restored: issueIds.length };
  }

  /** Issues assigned to me updated since `since` — for the digest. */
  async updatesSince(since) {
    if (!this.configured) {
      console.log('[linear:NOT CONFIGURED] updatesSince — returning []');
      return [];
    }
    const data = await this.gql(
      `query($since: DateTimeOrDuration!) {
        viewer {
          assignedIssues(first: 25, filter: { updatedAt: { gt: $since } }) {
            nodes {
              id identifier title updatedAt
              state { name }
              comments(last: 1) { nodes { body user { name } } }
            }
          }
        }
      }`,
      { since: since.toISOString() }
    );
    return data.viewer.assignedIssues.nodes.map((n) => ({
      id: n.id,
      identifier: n.identifier,
      title: n.title,
      state: n.state?.name || '',
      lastComment: n.comments?.nodes?.[0]
        ? { author: n.comments.nodes[0].user?.name || '?', body: n.comments.nodes[0].body }
        : null,
    }));
  }
}

/** Convenience: build a LinearClient from the app config. */
export function createLinearClient(config) {
  return new LinearClient({ apiKey: config.linear?.apiKey, dryRun: config.dryRun });
}
