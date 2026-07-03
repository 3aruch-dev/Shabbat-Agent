/**
 * Twilio messaging client — WhatsApp (primary) + SMS (fallback).
 *
 * Uses Twilio's REST API directly via fetch — no SDK dependency.
 * Every send respects dry-run mode: messages are logged, not sent.
 */
import { smsTruncate } from '../utils/message-formatter.js';

const TWILIO_API = 'https://api.twilio.com/2010-04-01';

export class Messenger {
  /**
   * @param {object} cfg  config.twilio + { dryRun }
   * @param {function} [fetchImpl]  injectable fetch for testing
   */
  constructor(cfg, fetchImpl = fetch) {
    this.accountSid = cfg.accountSid;
    this.authToken = cfg.authToken;
    this.whatsappFrom = cfg.whatsappFrom;
    this.smsFrom = cfg.smsFrom;
    this.dryRun = Boolean(cfg.dryRun);
    this.fetchImpl = fetchImpl;
  }

  get configured() {
    return Boolean(this.accountSid && this.authToken);
  }

  async #post(payload) {
    if (this.dryRun || !this.configured) {
      const mode = this.dryRun ? 'DRY RUN' : 'NOT CONFIGURED';
      console.log(`[twilio:${mode}] ${payload.From} → ${payload.To}`);
      console.log(`  ${payload.Body.split('\n').join('\n  ')}`);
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

/** Convenience: build a Messenger from the app config. */
export function createMessenger(config) {
  return new Messenger({ ...config.twilio, dryRun: config.dryRun });
}
