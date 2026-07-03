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

## Gmail — Phase 2 ✅

Client: [`src/api/gmail.js`](../src/api/gmail.js). OAuth2 refresh-token flow (`scripts/gmail-auth.js` mints the token; scopes: `gmail.settings.basic`, `gmail.send`, `gmail.readonly`).

- `setVacation({start, end})` → `PUT /settings/vacation` with epoch-ms `startTime`/`endTime` — Google enforces the window server-side (set-early design, PHASE2-DESIGN §3.1). Idempotent.
- `clearVacation()` → same endpoint, `enableAutoReply: false`.
- `sendEmail({to, subject, body})` → `POST /messages/send` with base64url RFC822 (message-queue Email items).
- `listUnreadSince(date)` → `GET /messages?q=is:unread after:<epoch-sec>` + per-message metadata fetch (Sunday digest).

Mutations respect dry-run; reads pass through when configured.

## Built-in issue tracker ✅

Client: [`src/api/issues.js`](../src/api/issues.js) — a personal tracker over the Notion `Issues` database (`NOTION_DB_ISSUES`), replacing the earlier Linear integration to keep the project independent of employer tooling.

- `listOpen()` — non-done issues, sorted P0→P3 (CLI + Friday snapshot).
- `create(title, {priority, labels, notes})` / `complete(titleQuery)` — CLI (`node src/index.js issues`).
- `updatesSince(date)` — issues created/edited in the window via Notion's `last_edited_time` timestamp filter, each flagged `isNew` (Sunday digest).

No notifications are ever pushed, so the Friday shutdown has nothing to mute — it just records the open-issue snapshot in `Away Status`.

## Sefaria (Torah text) — Phase 3 ⏳

Planned: `GET https://www.sefaria.org/api/texts/{ref}` for parsha text and commentary to enrich discussion prompts.
