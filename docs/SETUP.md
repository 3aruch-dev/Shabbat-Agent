# Setup guide

Step-by-step setup for Twilio, Notion, and GitHub Actions. Everything runs in **dry-run mode by default** — nothing is sent until you flip `DRY_RUN=false`.

## 0. Prerequisites

- Node.js 18+ (22 recommended)
- A GitHub account (the repo lives at `3aruch-dev/Shabbat-Agent`)
- A Notion workspace
- A Twilio account

## 1. Clone and install

```bash
git clone https://github.com/3aruch-dev/Shabbat-Agent.git
cd Shabbat-Agent
npm install          # no runtime deps — this just sets up scripts
cp config/.env.example .env
```

Verify the basics immediately (works with an empty `.env`):

```bash
node src/index.js times                       # prints this week's Shabbat times
DRY_RUN=true node src/index.js meal-planning  # full dry-run with sample recipes
```

## 2. Twilio (WhatsApp + SMS)

1. Sign up at <https://www.twilio.com> and verify your phone number.
2. Copy the **Account SID** and **Auth Token** from the Console dashboard into `.env` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`).
3. **WhatsApp sandbox** (free, good for months of testing): Console → Messaging → Try it out → Send a WhatsApp message. Join the sandbox from your phone by sending the join code to the sandbox number. Set `TWILIO_WHATSAPP_FROM=whatsapp:+14155238886` (the sandbox number). Every guest must also join the sandbox — fine for testing with yourself; production needs an approved WhatsApp Business sender.
4. **SMS**: buy a number (Console → Phone Numbers → Buy). An Israeli `+972` number or a US number both work for outbound. Set `TWILIO_SMS_FROM`.
5. Set `OWNER_WHATSAPP` and `OWNER_SMS` to your own number in E.164 format (`+9725...`).
6. **Interactive RSVP buttons** (optional, production only): Console → Content Template Builder → create a `twilio/quick-reply` template with body variables `{{1}}`–`{{4}}` (guest name, date, time, location) and three buttons whose IDs are `rsvp_yes`, `rsvp_no`, `rsvp_maybe`. Submit for WhatsApp approval (~1 day), then set `TWILIO_CONTENT_SID_INVITE` to the HX… SID. Invitations automatically use buttons when this is set and fall back to plain text otherwise.

Test:

```bash
DRY_RUN=true node src/index.js prep-reminders --force noon   # logs the message
# When ready: set DRY_RUN=false in .env and re-run to actually receive it
```

## 3. Notion

> ⚠️ Use your **personal** Notion workspace, not an employer one — this project is deliberately independent of employer tooling.

The whole setup is one command:

1. In your personal workspace, create an integration at <https://www.notion.so/my-integrations> → copy the secret into `NOTION_API_KEY` in `.env`.
2. Create one empty page (e.g. "Shabbat Agent"), connect the integration to it (••• → Connections), and put its ID (the 32-hex segment of the URL) in `NOTION_PARENT_PAGE_ID` in `.env`.
3. Run:

```bash
node scripts/setup-notion.js
```

It creates all 11 databases with exact property names/types (including relations), seeds the sample recipes, guests, and prep-task templates, and prints the `NOTION_DB_*` lines to paste into `.env`. It refuses to run twice against the same page, so no duplicates.

Until Notion is configured, workflows automatically fall back to the sample JSON files — you can develop end-to-end without it.

## 4. Gmail (auto-responder, queue emails, digest)

1. In [Google Cloud Console](https://console.cloud.google.com): create a project → APIs & Services → enable **Gmail API**.
2. OAuth consent screen: External, add your own address as a test user (stays in "Testing" — fine for personal use).
3. Credentials → Create OAuth client ID → type **Web application** → authorized redirect URI `http://localhost:8765/callback`.
4. Put `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET` in `.env`, then run:

```bash
node scripts/gmail-auth.js   # opens consent URL, prints GMAIL_REFRESH_TOKEN
```

5. Add all three `GMAIL_*` values to `.env` and GitHub secrets.

The vacation window is set **early** (Friday noon) with explicit start/end times — Google enforces it server-side, so nothing breaks if a later run fails.

## 5. Built-in issue tracker

The agent ships its own tracker — a Notion `Issues` database (see [`config/notion-schema.json`](../config/notion-schema.json)), fully independent of any employer tooling. Create the database, share it with your integration, and set `NOTION_DB_ISSUES`.

Use it from the terminal:

```bash
node src/index.js issues                                        # list open, by priority
node src/index.js issues --add "Fix webhook TLS" --priority P1 --labels "infra"
node src/index.js issues --done "webhook"                       # complete by title match
```

…or edit the database directly in Notion on any device. The agent touches it twice a week: Friday's shutdown snapshots what's open into `Away Status`, and Sunday's digest lists what was created or updated during Shabbat (P0s float to "Needs attention"). It never pushes notifications, so there's nothing to mute on Friday — quiet by construction.

## 6. GitHub Actions

1. Push the repo to `github.com/3aruch-dev/Shabbat-Agent`.
2. Push all secrets and variables in one command (requires `gh auth login`):

```bash
./scripts/setup-github-secrets.sh
```

It reads your `.env`, sets every secret the workflows reference, skips empty ones (re-run any time you add credentials), and sets the `DRY_RUN=true` variable. Manual alternative: Settings → Secrets and variables → Actions.
3. `DRY_RUN` stays `true` until you finish a clean soak week; flip with `gh variable set DRY_RUN --repo 3aruch-dev/Shabbat-Agent --body false`.
4. Schedules (GitHub cron is **UTC**; Israel is UTC+3 summer / UTC+2 winter):
   - `meal-plan-trigger.yml` — Tue 07:00 UTC (10:00 IDT)
   - `prep-reminders-trigger.yml` — every 15 min Friday 05:00–17:00 UTC; self-gating, only the four real slots fire. The noon slot also sets the Gmail vacation window.
   - `shutdown-trigger.yml` — every 15 min Thu+Fri; fires once at candles − 2h (open-issues snapshot, Away Status record)
   - `reopen-trigger.yml` — every 15 min Saturday evening; fires once at Havdalah + 15 (Gmail unset, message queue)
   - `digest-trigger.yml` — Sun 05:30 UTC (08:30 IDT)
5. Test manually first: Actions tab → pick a workflow → Run workflow (Phase 2 workflows accept a `force` input to skip the time gate; everything respects the `DRY_RUN` variable).

Note: GitHub schedules can start a few minutes late. The 15-minute self-gating window absorbs this for reminders; for the Tuesday prompt, ±10 minutes doesn't matter.

## 7. Inbound RSVPs (webhook)

Guest replies require a public HTTPS endpoint — see [`WEBHOOK-HANDLERS.md`](WEBHOOK-HANDLERS.md). For local testing:

```bash
node src/webhook-server.js   # listens on :3000
# then simulate an inbound message without Twilio:
DRY_RUN=true node src/index.js rsvp --from "+972500000001" --body "Yes! I'm vegetarian"
```

## 8. Go-live checklist

- [ ] `npm test` and `npm run lint` pass
- [ ] Dry-run of each workflow looks right (message content, times, timezone)
- [ ] Twilio numbers verified; you received a real test message
- [ ] Notion databases shared with the integration; a dry-run logs sensible writes
- [ ] GitHub secrets set; a manual `workflow_dispatch` run succeeds
- [ ] Flip `DRY_RUN` repo variable to `false`
- [ ] After the first autonomous Friday, review Actions logs and Twilio delivery logs

## Security checklist

- `.env` is git-ignored — never commit it. Rotate the Twilio auth token if it ever leaks (quarterly rotation recommended).
- Webhook endpoint validates `X-Twilio-Signature`; keep `WEBHOOK_PUBLIC_URL` accurate or validation fails.
- Keep the Notion workspace private; guest dietary data lives there.
- Don't log message bodies in production beyond what the RSVP handler needs.
