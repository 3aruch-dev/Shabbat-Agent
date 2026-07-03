# Testing strategy

Tests use Node's built-in `node:test` runner — no dependencies.

```bash
npm test          # run all unit tests
npm run lint      # syntax-check every .js file
```

## Layout

- `unit/` — pure-function tests, no network:
  - `time-helpers.test.js` — timezone math, reminder scheduling, DST (IDT/IST)
  - `hebcal.test.js` — API URL construction + response parsing (fixture from the live API)
  - `rsvp-parser.test.js` — inbound message parsing (English + Hebrew, dietary, headcount)
  - `meal-planning.test.js` — menu suggestion, dietary filtering, ingredient aggregation
  - `message-formatter.test.js` — templates, SMS 160-char cap
  - `prep-reminders.test.js` — self-gating window logic, incl. a full-Friday sweep proving no reminder fires twice
- `integration/` — reserved for Phase 2 (mocked Twilio/Notion round-trips)

## Principles

1. Everything with logic is a pure function taking injected time/random/fetch — no mocking frameworks needed.
2. Network clients accept a `fetchImpl` parameter; tests pass fakes.
3. End-to-end verification is done via dry-run mode (`DRY_RUN=true node src/index.js <workflow>`), which hits the live Hebcal API (free, no auth) but never sends messages or writes to Notion.
4. Fully offline runs: set `HEBCAL_FIXTURE_FILE=tests/fixtures/hebcal-2026-07-10.json` to use a saved Hebcal response instead of the network.
