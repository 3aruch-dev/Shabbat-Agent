/**
 * Gmail client — vacation responder, send, and digest reads (Phase 2).
 *
 * Auth: OAuth2 refresh-token flow. Run `node scripts/gmail-auth.js`
 * once to obtain GMAIL_REFRESH_TOKEN (scopes: settings.basic, send,
 * readonly). At runtime the refresh token is exchanged for a
 * short-lived access token, cached per process.
 *
 * Design (PHASE2-DESIGN.md §3.1): the vacation window is SET EARLY
 * (Friday noon) with explicit startTime/endTime — Google enforces the
 * window server-side, so a stuck responder is structurally impossible
 * even if every later run fails.
 *
 * Dry-run: mutations (vacation set/clear, send) are logged, not
 * executed. Reads (digest) pass through when configured.
 */
import { retryingFetch } from '../utils/retry.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

const DEFAULT_SUBJECT = 'Observing Shabbat';
const DEFAULT_BODY =
  "I'm offline for Shabbat and will reply after Saturday night. " +
  'For anything urgent, it will keep — Shabbat Shalom.';

export class GmailClient {
  /**
   * @param {{clientId, clientSecret, refreshToken, dryRun?, retry?}} cfg
   * @param {function} [fetchImpl]
   */
  constructor(cfg, fetchImpl = fetch) {
    this.clientId = cfg.clientId;
    this.clientSecret = cfg.clientSecret;
    this.refreshToken = cfg.refreshToken;
    this.dryRun = Boolean(cfg.dryRun);
    this.fetchImpl = retryingFetch(fetchImpl, cfg.retry);
    this.accessToken = null;
  }

  get configured() {
    return Boolean(this.clientId && this.clientSecret && this.refreshToken);
  }

  #skip(action) {
    const mode = this.dryRun ? 'DRY RUN' : 'NOT CONFIGURED';
    console.log(`[gmail:${mode}] ${action}`);
    return { skipped: true, dryRun: this.dryRun };
  }

  async #token() {
    if (this.accessToken) return this.accessToken;
    const res = await this.fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: this.refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(`Gmail token exchange failed ${res.status}: ${data.error_description || data.error}`);
    }
    this.accessToken = data.access_token;
    return this.accessToken;
  }

  async #request(path, method = 'GET', body) {
    const token = await this.#token();
    const res = await this.fetchImpl(`${GMAIL_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(`Gmail API error ${res.status}: ${data.error?.message || JSON.stringify(data)}`);
    }
    return data;
  }

  /**
   * Set the vacation responder for an explicit window. Idempotent PUT —
   * safe to call from both the Friday noon run and the shutdown run.
   * @param {{start: Date, end: Date, subject?: string, body?: string}} opts
   */
  async setVacation({ start, end, subject = DEFAULT_SUBJECT, body = DEFAULT_BODY }) {
    if (this.dryRun || !this.configured) {
      return this.#skip(`setVacation ${start.toISOString()} → ${end.toISOString()} ("${subject}")`);
    }
    return this.#request('/settings/vacation', 'PUT', {
      enableAutoReply: true,
      responseSubject: subject,
      responseBodyPlainText: body,
      restrictToContacts: false,
      restrictToDomain: false,
      startTime: String(start.getTime()),
      endTime: String(end.getTime()),
    });
  }

  /** Disable the responder (belt-and-braces — endTime already expired it). */
  async clearVacation() {
    if (this.dryRun || !this.configured) return this.#skip('clearVacation');
    return this.#request('/settings/vacation', 'PUT', { enableAutoReply: false });
  }

  /** Send a plain-text email (message-queue Email items). */
  async sendEmail({ to, subject, body }) {
    if (this.dryRun || !this.configured) {
      return this.#skip(`sendEmail to=${to} subject="${subject}"`);
    }
    const rfc822 = [
      `To: ${to}`,
      `Subject: ${subject}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      body,
    ].join('\r\n');
    const raw = Buffer.from(rfc822, 'utf8').toString('base64url');
    return this.#request('/messages/send', 'POST', { raw });
  }

  /**
   * Unread messages received since `since` — for the Sunday digest.
   * Returns [{id, from, subject}], newest first, max `max` items.
   * Read-only: runs even in dry-run mode (when configured).
   */
  async listUnreadSince(since, { max = 25 } = {}) {
    if (!this.configured) {
      console.log('[gmail:NOT CONFIGURED] listUnreadSince — returning []');
      return [];
    }
    const epochSec = Math.floor(since.getTime() / 1000);
    const q = encodeURIComponent(`is:unread after:${epochSec}`);
    const list = await this.#request(`/messages?q=${q}&maxResults=${max}`);
    const ids = (list.messages || []).map((m) => m.id);

    const out = [];
    for (const id of ids) {
      // eslint-disable-next-line no-await-in-loop
      const msg = await this.#request(
        `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`
      );
      const headers = Object.fromEntries(
        (msg.payload?.headers || []).map((h) => [h.name.toLowerCase(), h.value])
      );
      out.push({ id, from: headers.from || '', subject: headers.subject || '(no subject)' });
    }
    return out;
  }
}

/** Convenience: build a GmailClient from the app config. */
export function createGmailClient(config) {
  return new GmailClient({
    clientId: config.gmail?.clientId,
    clientSecret: config.gmail?.clientSecret,
    refreshToken: config.gmail?.refreshToken,
    dryRun: config.dryRun,
  });
}
