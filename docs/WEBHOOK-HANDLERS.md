# Inbound WhatsApp/SMS webhook

Guest replies (RSVPs, dietary notes) arrive as Twilio webhooks. The handler is [`src/webhook-server.js`](../src/webhook-server.js); parsing lives in [`src/workflows/rsvp-handler.js`](../src/workflows/rsvp-handler.js).

## Request shape

Twilio POSTs `application/x-www-form-urlencoded`:

```
From=whatsapp:+972587654321   (or +972... for SMS)
To=whatsapp:+972512345678
Body=Yes! We're 2, I'm vegetarian and I'll bring wine
MessageSid=SMxxxxxxxx
X-Twilio-Signature: <base64 HMAC-SHA1>   (header)
```

## What the parser extracts

`parseRsvp(body)` returns:

| Field | Example input | Result |
|-------|--------------|--------|
| `status` | "Yes!", "כן, נגיע" | `Confirmed` |
| | "Sorry, can't make it", "לא אגיע" | `Declined` |
| | "not sure yet", "אולי" | `Maybe` |
| `dietary` | "I'm vegetarian and gluten-free" | `["Vegetarian","Gluten-Free"]` |
| `bringing` | "I'll bring wine and dessert" | `"wine and dessert"` |
| `headcount` | "we're 3 people", "party of 4" | `3` / `4` |

Order matters: maybe-words are checked before no/yes ("not sure" contains "sure"). Unclassifiable messages are stored with status untouched and no auto-reply is sent (a human should look).

## Guest matching

The sender's number is matched against `WhatsApp`/`SMS`/`Contact` phone properties in the Notion `Guests` database by comparing the last 9 digits (handles `+972 50…` vs `050…` formats). The matched guest's open RSVP row (`Status = Invited`) for the week is updated; otherwise a new row is created.

## Deployment

The webhook needs a public HTTPS URL. Options, simplest first:

1. **ngrok / Cloudflare Tunnel** (testing): `ngrok http 3000`, paste the URL into the Twilio number config.
2. **Small VPS + Caddy** (production): Caddy terminates TLS, proxies to `node src/webhook-server.js` under systemd.
3. **Serverless** (later): the handler logic is a plain function — porting to a Cloudflare Worker or Lambda is mechanical.

Set `WEBHOOK_PUBLIC_URL=https://your-host` so signature validation reconstructs the exact URL Twilio signed.

## Security

- **Signature validation**: HMAC-SHA1 over full URL + alphabetically-sorted POST params, keyed by the Twilio auth token, compared with `timingSafeEqual`. Invalid → 403. Skipped in dry-run for local testing.
- **Body size cap**: 64 KB, connection destroyed beyond that.
- **Response**: empty TwiML (`<Response></Response>`); actual replies go out via the REST API so they respect dry-run and fallback logic.
- Rate limiting beyond the size cap is deferred to the reverse proxy (Caddy/Cloudflare).

## Local simulation (no Twilio needed)

```bash
DRY_RUN=true node src/index.js rsvp --from "+972500000001" --body "Yes! I'm vegetarian, we're 2"
```
