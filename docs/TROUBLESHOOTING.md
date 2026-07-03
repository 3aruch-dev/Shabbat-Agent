# Troubleshooting

## Shabbat times look wrong

- Check `LOCATION_TIMEZONE`, `LOCATION_LAT`, `LOCATION_LNG` in `.env`. Run `node src/index.js times` and compare with <https://www.hebcal.com/shabbat>.
- In Jerusalem, set `CANDLE_LIGHTING_MINS=40` (default is 18).
- If times are exactly 2–3 hours off, something is rendering in UTC — the formatters in `time-helpers.js` always take a timezone; check any new code.

## No messages arriving

1. Is `DRY_RUN` still `true`? (Check `.env` locally and the repo **variable** in GitHub → Settings → Secrets and variables → Actions → Variables.)
2. `TWILIO_ACCOUNT_SID`/`AUTH_TOKEN` empty or wrong → the client logs `[twilio:NOT CONFIGURED]` instead of sending.
3. WhatsApp sandbox: the recipient must have joined the sandbox (send the join code first), and sandbox sessions expire after 72h of inactivity.
4. Phone format must be E.164: `+972501234567`, not `050-1234567`.
5. Check Twilio Console → Monitor → Logs → Messaging for delivery errors (error 63016 = outside sandbox session window).

## GitHub Actions didn't fire

- Cron is **UTC** — Tue 10:00 Israel = 07:00 UTC in summer, 08:00 in winter.
- GitHub disables schedules on repos with no activity for 60 days — push a commit or re-enable in the Actions tab.
- Scheduled runs can start up to ~10 min late. Reminders absorb this via the 15-min window; if a run starts so late that a window is skipped entirely, trigger `workflow_dispatch` with `force_slot`.
- Secrets aren't available to workflows triggered from forks.

## A Friday reminder fired twice / not at all

- Both crons overlapping? Make sure only one prep-reminders schedule exists.
- `REMINDER_WINDOW_MINS` must equal the cron interval (15). A larger window double-sends; a smaller one skips.
- Run locally to see the schedule: `DRY_RUN=true node src/index.js prep-reminders` prints candle time and what's due.

## Notion writes not appearing

- `[notion:NOT CONFIGURED]` in logs → `NOTION_API_KEY` or the database ID is missing.
- 404 from Notion → the database isn't shared with the integration (••• → Connections).
- Validation error → property names/types don't match `config/notion-schema.json` exactly (case-sensitive).

## Guest replies not updating Notion

- The webhook must be reachable over HTTPS and configured on the Twilio number ("A message comes in").
- 403 responses → signature validation failing: `WEBHOOK_PUBLIC_URL` must exactly match the URL configured in Twilio (scheme, host, path).
- Guest not matched → their number in Notion must share the last 9 digits with the sender.
- Test the parser directly: `node src/index.js rsvp --body "..."`.

## `fetch is not defined`

Node < 18. Upgrade (`node --version`); CI uses Node 22.

## FAQ

**Can I run everything without Notion or Twilio?** Yes — that's the default. Sample data + dry-run logs give a complete picture.

**How do I test a specific Friday?** `fetchShabbatTimes` accepts a `date`; for CLI testing, temporarily hardcode or wait for Phase 3's `--week` flag.

**What about Chag (holidays)?** Partially handled: the observed window spans the *earliest* candle lighting to the *latest* Havdalah that Hebcal's weekly endpoint returns, so a Chag falling on Thursday/Friday extends the auto-away and reminders correctly (the Thu+Fri cron sweep covers early starts). **Known limitation**: a Yom Tov that begins Saturday night or spans past Saturday (e.g. Shavuot on Sunday) is outside the weekly endpoint's range — the reopen job will fire after Shabbat as usual, so check those few weeks per year manually. Full multi-day chag support would need the Hebcal calendar endpoint (backlog).
