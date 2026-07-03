# API integrations reference

## Hebcal (Shabbat times + parsha) — Phase 1 ✅

Free, no auth. Client: [`src/api/hebcal.js`](../src/api/hebcal.js).

```
GET https://www.hebcal.com/shabbat?cfg=json
      &latitude=32.0853&longitude=34.7818&tzid=Asia/Jerusalem
      &b=18          # candle-lighting minutes before sunset (40 in Jerusalem)
      &M=on          # Havdalah at nightfall (tzeit) rather than fixed offset
      &leyning=on    # include Torah/haftarah references
      [&gy=2026&gm=7&gd=10]   # optional: specific week
```

Response `items[]` categories used: `candles` (candle lighting datetime, ISO with offset), `havdalah`, `parashat` (name, Hebrew, `leyning.torah`), `holiday` (used for Erev Chag detection in Phase 3).

Notes:
- Times arrive as ISO strings with the correct UTC offset — `new Date()` parses them safely; DST is Hebcal's problem, not ours.
- Holiday weeks may omit `parashat` or add `holiday` items; the parser tolerates both.

## Twilio (WhatsApp + SMS) — Phase 1 ✅

Client: [`src/api/twilio.js`](../src/api/twilio.js). Plain REST, Basic auth, form-encoded.

```
POST https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json
  From=whatsapp:+14155238886   # or SMS number without prefix
  To=whatsapp:+972...
  Body=...
```

- WhatsApp formatting: `*bold*`, `_italic_`, emoji, multiline. Keep under ~1000 chars.
- SMS is truncated to one 160-char segment by `smsTruncate()`.
- Fallback: `sendToContact()` tries the preferred channel, falls back to SMS on failure.
- Interactive buttons (Twilio Content API) are Phase 2; Phase 1 parses free-text replies instead.
- Inbound: Twilio POSTs form-encoded params (`From`, `Body`, `MessageSid`) to the webhook — see [`WEBHOOK-HANDLERS.md`](WEBHOOK-HANDLERS.md).

## Notion — Phase 1 ✅

Client: [`src/api/notion.js`](../src/api/notion.js). REST, `Notion-Version: 2022-06-28`.

- `queryDatabase(id, {filter, sorts})` — auto-paginates (100/page).
- `createPage(databaseId, properties)` / `updatePage(pageId, properties)` — no-ops (logged) in dry-run.
- `prop.*` builders and `read.*` extractors keep property plumbing in one place.
- Rate limit: ~3 requests/second — irrelevant at this volume, but the digest generator (Phase 2) should batch.
- Schemas: [`config/notion-schema.json`](../config/notion-schema.json).

## Gmail (auto-responder) — Phase 2 ⏳

Stub: [`src/api/gmail.js`](../src/api/gmail.js). Planned:

```
PUT https://gmail.googleapis.com/gmail/v1/users/me/settings/vacation
Authorization: Bearer {access_token from refresh token}
{
  "enableAutoReply": true,
  "responseSubject": "Observing Shabbat",
  "responseBodyPlainText": "I'm offline for Shabbat. Back Saturday night.",
  "startTime": "<epoch ms of candle lighting>",
  "endTime": "<epoch ms of Havdalah>"
}
```

Requires OAuth2 (client ID/secret + refresh token with `gmail.settings.basic` scope).

## Linear — Phase 2 ⏳

Stub: [`src/api/linear.js`](../src/api/linear.js). Planned: GraphQL with `LINEAR_API_KEY`; add a `Shabbat` label to assigned issues before candles and remove after Havdalah; query issue history for the Sunday digest.

## Sefaria (Torah text) — Phase 3 ⏳

Planned: `GET https://www.sefaria.org/api/texts/{ref}` for parsha text and commentary to enrich discussion prompts.
