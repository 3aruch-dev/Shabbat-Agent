# Go-live checklist — your steps, in order

Everything the code needs from you, start to finish. Total hands-on time: ~40 minutes, then a one-week soak. Terminal steps assume you're in the repo folder (`~/Documents/Claude/Projects/"Shabbat Agent"`).

---

## Step 1 — Push the code (1 min)

```bash
git push
```

Seven commits go up. Then open the repo's **Actions** tab and confirm the "Tests" workflow runs green.

---

## Step 2 — Notion, in your PERSONAL workspace (10 min)

Do this in your personal Notion account — not deepdub.ai.

1. Go to <https://www.notion.so/my-integrations> → **New integration** → name it `Shabbat Agent`, pick your personal workspace → copy the **Internal Integration Secret**.
2. In Notion, create one empty page called **Shabbat Agent**. On that page: **•••** (top right) → **Connections** → add your `Shabbat Agent` integration.
3. Copy the page ID: it's the 32-character hex string at the end of the page URL (ignore any `?v=` part).
4. Locally:

```bash
cp config/.env.example .env        # if you haven't already
# edit .env and fill in:
#   NOTION_API_KEY=secret_xxx
#   NOTION_PARENT_PAGE_ID=<the 32-hex id>
node scripts/setup-notion.js
```

5. The script prints 12 `NOTION_DB_*=...` lines — paste them into `.env`.

**Check**: your Notion page now shows 11 databases; Recipes has 9 entries.

---

## Step 3 — Twilio (15 min)

1. Sign up at <https://www.twilio.com/try-twilio> (free trial), verify your phone.
2. From the Console dashboard, copy **Account SID** and **Auth Token** into `.env` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`).
3. **WhatsApp sandbox**: Console → Messaging → Try it out → *Send a WhatsApp message*. From your phone, WhatsApp the shown join code (e.g. `join yellow-cat`) to **+1 415 523 8886**. In `.env`:
   ```
   TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
   OWNER_WHATSAPP=+9725XXXXXXXX      # your number, E.164
   OWNER_SMS=+9725XXXXXXXX
   ```
4. (Optional now, needed for guest SMS later) Buy a number: Console → Phone Numbers → Buy → set `TWILIO_SMS_FROM`.

**Check — your first real message**:

```bash
DRY_RUN=false node src/index.js prep-reminders --force noon
```

You should receive the Friday checklist on WhatsApp within seconds. (Sandbox sessions expire after 72h idle — re-send the join code if messages stop.)

---

## Step 4 — Gmail (10 min)

1. <https://console.cloud.google.com> → New project (any name) → **APIs & Services → Library** → enable **Gmail API**.
2. **OAuth consent screen**: External → fill the two required fields → add your own Gmail as a **test user** (stays in "Testing" mode — fine forever for personal use).
3. **Credentials → Create credentials → OAuth client ID** → type **Web application** → add authorized redirect URI exactly: `http://localhost:8765/callback`.
4. Copy client ID + secret into `.env` (`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`), then:

```bash
node scripts/gmail-auth.js
```

Open the printed URL, approve, and paste the printed `GMAIL_REFRESH_TOKEN=...` into `.env`.

**Check**:

```bash
DRY_RUN=false node src/index.js digest
```

You should get a WhatsApp digest of your actual unread mail.

---

## Step 5 — GitHub secrets (2 min)

```bash
gh auth status || gh auth login    # as 3aruch-dev
./scripts/setup-github-secrets.sh
```

Re-run it whenever you add more credentials to `.env`. It sets `DRY_RUN=true` as a repo variable — leave it.

---

## Step 6 — Soak week (0 min hands-on)

Let the schedule run one full cycle in dry-run. Skim the Actions logs after each:

| When (Israel time) | Workflow | What to look for |
|---|---|---|
| Tue ~10:00 | Meal Planning | menu + shopping list in logs, Notion draft created |
| Thu ~19:00 | RSVP Summary | skips gracefully (no invites yet) |
| Fri ~12:00 | Prep Reminders | noon slot fires once; Gmail vacation PUT logged |
| Fri ~2h before candles | Digital Shutdown | fires once, issues snapshot recorded |
| Fri ~14:00 | Parsha Summary | correct parsha, sensible prompts |
| Sat ~Havdalah+15 | Reopen + Queue | fires once, after dark |
| Sun 08:30 | Digest | your real unread mail summarized |

Anything failing pings you via the failure-alert step (once Twilio secrets are in).

---

## Step 7 — Go live (1 min)

```bash
gh variable set DRY_RUN --repo 3aruch-dev/Shabbat-Agent --body false
```

From now on messages actually send. Watch the first live Friday.

---

## Later, when you want them

- **Guest RSVPs inbound**: run `node src/webhook-server.js` behind ngrok or a small VPS, point the Twilio number's "A message comes in" webhook at it — [`WEBHOOK-HANDLERS.md`](WEBHOOK-HANDLERS.md).
- **RSVP buttons**: Twilio Console → Content Template Builder → quick-reply template (button IDs `rsvp_yes` / `rsvp_no` / `rsvp_maybe`) → after WhatsApp approval, set `TWILIO_CONTENT_SID_INVITE` and re-run the secrets script.
- **Real guests**: add them to the Notion Guests DB with `Invite by default` checked (the 3 seeded samples are fake numbers, unchecked).
- **Your recipes**: replace/extend the 9 samples; keep `Ingredients` as a JSON array or one-per-line text.
- **Jerusalem candle times**: if you ever move, set `CANDLE_LIGHTING_MINS=40`.

## If something breaks

[`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) covers the common cases: wrong times (timezone), silent Twilio (sandbox expiry, E.164 format), Notion 404s (integration not connected to the database), and cron quirks (UTC offsets, GitHub's ~10-min delays).
