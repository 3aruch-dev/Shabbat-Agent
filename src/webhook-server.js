#!/usr/bin/env node
/**
 * Twilio inbound webhook server — receives WhatsApp/SMS replies
 * (guest RSVPs) and routes them through the RSVP handler.
 *
 * Zero dependencies (node:http). Run behind HTTPS in production
 * (e.g. a small VPS + Caddy, Cloudflare Tunnel, or ngrok for testing):
 *
 *   node src/webhook-server.js            # listens on :3000
 *   PORT=8080 node src/webhook-server.js
 *
 * Point the Twilio phone number's "A message comes in" webhook at
 * POST https://<your-host>/webhook/twilio
 *
 * Security: validates the X-Twilio-Signature header (HMAC-SHA1 of the
 * full URL + sorted POST params, keyed by your auth token). Requests
 * with a bad signature get 403. See docs/WEBHOOK-HANDLERS.md.
 */
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { buildContext } from './agent.js';
import { handleInbound } from './workflows/rsvp-handler.js';

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_URL = process.env.WEBHOOK_PUBLIC_URL || ''; // e.g. https://agent.example.com

/** Validate Twilio's request signature. Exported for tests. */
export function validateTwilioSignature(authToken, signature, url, params) {
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((k) => k + params[k])
      .join('');
  const expected = createHmac('sha1', authToken).update(data, 'utf8').digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature || '');
  return a.length === b.length && timingSafeEqual(a, b);
}

function parseForm(body) {
  return Object.fromEntries(new URLSearchParams(body));
}

async function main() {
  const ctx = await buildContext();
  const authToken = ctx.config.twilio.authToken;

  const server = createServer((req, res) => {
    if (req.method !== 'POST' || !req.url.startsWith('/webhook/twilio')) {
      res.writeHead(404).end('Not found');
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 64 * 1024) req.destroy(); // basic abuse guard
    });
    req.on('end', async () => {
      const params = parseForm(body);

      if (authToken && !ctx.config.dryRun) {
        const url = `${PUBLIC_URL || `http://localhost:${PORT}`}${req.url}`;
        const ok = validateTwilioSignature(
          authToken,
          req.headers['x-twilio-signature'],
          url,
          params
        );
        if (!ok) {
          console.warn(`[webhook] rejected request with bad signature from ${req.socket.remoteAddress}`);
          res.writeHead(403).end('Forbidden');
          return;
        }
      }

      try {
        const result = await handleInbound(ctx, params);
        console.log(`[webhook] handled RSVP from ${result.guestName}: ${result.status}`);
        // Empty TwiML response — replies are sent via the REST API
        res.writeHead(200, { 'Content-Type': 'text/xml' });
        res.end('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
      } catch (err) {
        console.error(`[webhook] error: ${err.message}`);
        res.writeHead(500).end('Internal error');
      }
    });
  });

  server.listen(PORT, () => {
    console.log(`[webhook] listening on :${PORT} (POST /webhook/twilio)`);
    if (ctx.config.dryRun) console.log('[webhook] DRY RUN — signature check disabled, no sends');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`[webhook] fatal: ${err.message}`);
    process.exit(1);
  });
}
