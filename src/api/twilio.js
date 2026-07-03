/**
 * Twilio messaging client — WhatsApp (primary) + SMS (fallback).
 *
 * Uses Twilio's REST API directly via fetch — no SDK dependency.
 * Every send respects:
 *   1. Dry-run mode — messages are logged, not sent.
 *   2. The Shabbat guard (FR6) — live sends inside the Shabbat window
 *      throw; dry-run logs a warning. Post-Havdalah jobs opt out with
 *      `allowDuringShabbat` (the message-queue processor runs at the
 *      window boundary).
 *   3. Retry policy — network errors and 429/5xx are retried with
 *      exponential backoff.
 */
import { smsTruncate } from '../utils/message-formatter.js';
import { retryingFetch } from '../utils/retry.js';
import { shabbatWindow, isDuringShabbat } from '../utils/shabbat-guard.js';

const TWILIO_API = 'https://api.twilio.com/2010-04-01';

export class Messenger {
  /**
   * @param {object} cfg  config.twilio + { dryRun, shabbatWindow, allowDuringShabbat, now, retry }
   * @param {function} [fetchImpl]  injectable fetch for testing
   */
  constructor(cfg, fetchImpl = fetch) {
    this.accountSid = cfg.accountSid;
    this.authToken = cfg.authToken;
    this.whatsappFrom = cfg.whatsappFrom;
    this.smsFrom = cfg.smsFrom;
    this.dryRun = Boolean(cfg.dryRun);
    this.shabbatWindow = cfg.shabbatWindow || null;
    this.allowDuringShabbat = Boolean(cfg.allowDuringShabbat);
    this.now = cfg.now || (() => new Date());
    this.fetchImpl = retryingFetch(fetchImpl, cfg.retry);
  }

  get configured() {
    return Boolean(this.accountSid && this.authToken);
  }

  /**
   * FR6 enforcement. Returns true when the send may proceed.
   * Live mode inside the window → throw. Dry-run inside the window →
   * warn loudly but continue (nothing is sent anyway, and suppressing
   * the log would hide what the workflow tried to do).
   */
  #guardShabbat() {
    if (this.allowDuringShabbat || !isDuringShabbat(this.shabbatWindow, this.now())) {
      return;
    }
    if (this.dryRun || !this.configured) {
      console.warn('[twilio:SHABBAT GUARD] ⚠️ live mode would refuse this send (inside Shabbat window)');
      return;
    }
    throw new Error(
      'Shabbat guard: refusing to send during the Shabbat window ' +
        `(${this.shabbatWindow.start.toISOString()} → ${this.shabbatWindow.end.toISOString()}). ` +
        'Post-Havdalah jobs must set allowDuringShabbat.'
    );
  }

  async #post(payload) {
    this.#guardShabbat();

    if (this.dryRun || !this.configured) {
      const mode = this.dryRun ? 'DRY RUN' : 'NOT CONFIGURED';
      const preview = payload.Body
        ? payload.Body.split('\n').join('\n  ')
        : `[template ${payload.ContentSid}] vars=${payload.ContentVariables}`;
      console.log(`[twilio:${mode}] ${payload.From} → ${payload.To}`);
      console.log(`  ${preview}`);
      return { sid: 'DRY_RUN', status: 'logged', dryRun: true };
    }

    const url = `${TWILIO_API}/Accounts/${this.accountSid}/Messages.json`;
    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(payload).toString(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(`Twilio error ${res.status}: ${data.message || JSON.stringify(data)}`);
    }
    return data;
  }

  /** Send a WhatsApp message. `to` is E.164 (e.g. +9725...). */
  async sendWhatsApp(to, body) {
    return this.#post({
      From: this.whatsappFrom.startsWith('whatsapp:')
        ? this.whatsappFrom
        : `whatsapp:${this.whatsappFrom}`,
      To: to.startsWith('whatsapp:') ? to : `whatsapp:${to}`,
      Body: body,
    });
  }

  /**
   * Send an approved WhatsApp template with interactive buttons
   * (Twilio Content API). Used for RSVP invitations once the template
   * is approved; plain-text sends remain the fallback.
   *
   * @param {string} to  E.164 number
   * @param {string} contentSid  approved Content SID (HX…)
   * @param {Record<string,string>} variables  template variables {"1": "Sarah", …}
   */
  async sendWhatsAppTemplate(to, contentSid, variables = {}) {
    return this.#post({
      From: this.whatsappFrom.startsWith('whatsapp:')
        ? this.whatsappFrom
        : `whatsapp:${this.whatsappFrom}`,
      To: to.startsWith('whatsapp:') ? to : `whatsapp:${to}`,
      ContentSid: contentSid,
      ContentVariables: JSON.stringify(variables),
    });
  }

  /** Send an SMS. Body is truncated to a single 160-char segment. */
  async sendSMS(to, body) {
    return this.#post({
      From: this.smsFrom,
      To: to,
      Body: smsTruncate(body),
    });
  }

  /**
   * Send via the contact's preferred channel, falling back to SMS if
   * WhatsApp delivery throws.
   *
   * @param {{name?: string, whatsapp?: string, sms?: string, preferredChannel?: string}} contact
   * @param {{whatsapp: string, sms: string}} bodies  per-channel message text
   */
  async sendToContact(contact, bodies) {
    const prefersSms = (contact.preferredChannel || '').toLowerCase() === 'sms';
    const waNumber = contact.whatsapp || contact.phone;
    const smsNumber = contact.sms || contact.phone || contact.whatsapp;

    if (!prefersSms && waNumber) {
      try {
        return await this.sendWhatsApp(waNumber, bodies.whatsapp);
      } catch (err) {
        if (/Shabbat guard/.test(err.message)) throw err; // never "fall back" around FR6
        console.warn(`[twilio] WhatsApp to ${contact.name || waNumber} failed (${err.message}); falling back to SMS`);
      }
    }
    if (smsNumber) {
      return this.sendSMS(smsNumber, bodies.sms);
    }
    if (this.dryRun || !this.configured) {
      // No number set yet — still show what would have been sent
      return this.sendWhatsApp(`+000000000 (${contact.name || 'unset contact'})`, bodies.whatsapp);
    }
    throw new Error(`No usable contact number for ${contact.name || 'contact'}`);
  }
}

/**
 * Convenience: build a Messenger from the app config.
 * Pass this week's Hebcal `times` to arm the Shabbat guard.
 */
export function createMessenger(config, times) {
  return new Messenger({
    ...config.twilio,
    dryRun: config.dryRun,
    shabbatWindow: times ? shabbatWindow(times) : null,
  });
}
