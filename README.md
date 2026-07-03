# 🕯️ Shabbat Agent

An autonomous scheduling, meal-planning, and coordination system for seamless Shabbat preparation. Integrates halachic times (Hebcal), meal planning and guest coordination (Notion), and messaging via WhatsApp + SMS (Twilio).

**Status**: Phase 1 (MVP) implemented · **Owner**: Baruch · **Repo**: [3aruch-dev/Shabbat-Agent](https://github.com/3aruch-dev/Shabbat-Agent)

---

## What it does

| | Workflow | When | Status |
|---|---|---|---|
| 🍽️ | **Meal planning** — menu suggestion from recipe DB, dietary filtering, aggregated shopping list | Tue 10:00 | ✅ Phase 1 |
| 🕯️ | **Prep reminders** — Friday checklist anchored to actual candle-lighting time | Fri 12:00, T-120, T-30, T-5 | ✅ Phase 1 |
| 👋 | **Guest invitations** — WhatsApp/SMS invites via each guest's preferred channel | Tue / on demand | ✅ Phase 1 |
| 📬 | **RSVP tracking** — interactive Yes/No/Maybe buttons + free-text parsing (English + Hebrew): status, dietary, headcount | inbound webhook | ✅ (buttons need template approval) |
| 📊 | **RSVP summary** — confirmed/declined/pending + dietary rollup to the host | Thu 19:00 | ✅ Phase 2 |
| 🔕 | **Digital shutdown** — Gmail auto-away (set-early), open-issues snapshot | Fri 12:00 + candles − 2h | ✅ Phase 2 (needs credentials) |
| 📤 | **Reopen + message queue** — Gmail unset, queued sends | Sat, Havdalah + 15m | ✅ Phase 2 (needs credentials) |
| 📋 | **Post-Shabbat digest** — unread email + issue-tracker updates, urgency flags | Sun 08:30 | ✅ Phase 2 (needs credentials) |
| 🎯 | **Built-in issue tracker** — Notion-backed, CLI + digest integration, no employer tooling | CLI / always | ✅ |
| 📖 | **Torah portion** — theme + table discussion prompts for all 54 parshiot (offline dataset + Sefaria links) | Fri 14:00 | ✅ Phase 3 |
| 📈 | **Hosting analytics** — attendance leaders, response rates, dietary mix | Monthly | ✅ Phase 3 |
| 🚨 | **Failure alerts** — WhatsApp ping when any scheduled workflow fails (suppressed during Shabbat) | on failure | ✅ Phase 3 |

## Quick start

```bash
git clone https://github.com/3aruch-dev/Shabbat-Agent.git
cd Shabbat-Agent
cp config/.env.example .env

# Works immediately — no accounts needed:
node src/index.js times                        # this week's candle lighting & Havdalah
DRY_RUN=true node src/index.js meal-planning   # full dry-run with sample recipes
DRY_RUN=true node src/index.js prep-reminders --force noon
DRY_RUN=true node src/index.js rsvp --from "+972500000001" --body "Yes! I'm vegetarian"

npm test        # unit tests (node:test — zero dependencies)
npm run lint    # syntax check
```

Everything defaults to **dry-run**: messages and Notion writes are logged, never sent, until you configure credentials and set `DRY_RUN=false`. Setup for Twilio, Notion, and GitHub Actions: [`docs/SETUP.md`](docs/SETUP.md).

## Architecture

```
GitHub Actions (cron, UTC)
  Tue 07:00 ──► meal-planning       Fri */15 ──► prep-reminders (self-gating)
        │                                 │
        ▼                                 ▼
   src/index.js ── buildContext() ── Hebcal (times+parsha) ── workflows
        │                                 │
        ▼                                 ▼
     Notion (recipes, guests, RSVPs)   Twilio (WhatsApp ▸ SMS fallback)
                                          ▲
   src/webhook-server.js ◄── inbound guest replies (signature-validated)
```

Key properties (details in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)):

- **Zero runtime dependencies** — Node 18+ `fetch`, `node:test`, `node:crypto`. Nothing to install, audit, or break.
- **Self-gating Friday scheduler** — candle lighting moves weekly; a 15-min cron + window arithmetic fires each reminder exactly once, statelessly, DST-proof (proven by a sweep test).
- **Dry-run enforced at the client layer** — no code path can accidentally send.
- **Notion optional** — falls back to `examples/*.json` so the whole pipeline runs before any setup.

## Repository layout

```
src/
  index.js              CLI entry (workflow dispatch)
  agent.js              shared context: config + times + clients
  webhook-server.js     inbound Twilio webhook (RSVPs)
  api/                  hebcal, notion, twilio, gmail, issues (built-in tracker)
  workflows/            meal-planning, prep-reminders, guest-invitations,
                        rsvp-handler · shutdown/queue/digest (Phase 2 stubs)
  utils/                time-helpers, message-formatter, notion-templates
config/                 .env.example, notion-schema.json
docs/                   SETUP, API-INTEGRATIONS, ARCHITECTURE,
                        WEBHOOK-HANDLERS, TROUBLESHOOTING
examples/               message-templates.md, sample-recipes/guests.json
tests/unit/             node:test suites (see tests/README.md)
.github/workflows/      cron triggers + CI
```

## Documentation

| Document | Purpose |
|----------|---------|
| [`spec.md`](spec.md) | Detailed 16-section specification |
| [`ROADMAP.md`](ROADMAP.md) | Phase breakdown, timeline, success metrics |
| [`docs/SETUP.md`](docs/SETUP.md) | Twilio, Notion, GitHub Actions setup + go-live checklist |
| [`docs/API-INTEGRATIONS.md`](docs/API-INTEGRATIONS.md) | Hebcal, Twilio, Notion, Gmail, issue-tracker reference |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Design decisions and data flow |
| [`docs/PHASE2-DESIGN.md`](docs/PHASE2-DESIGN.md) | Phase 2 system design: auto-away, message queue, digest, RSVP buttons |
| [`docs/WEBHOOK-HANDLERS.md`](docs/WEBHOOK-HANDLERS.md) | Inbound RSVP handling, signature validation, deployment |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Common issues and FAQ |

## Roadmap

- **Phase 1 — MVP** ✅: Hebcal integration, meal planning, guest invites, RSVP parsing, Friday reminders, dry-run mode, CI
- **Phase 2 — Automation**: Gmail auto-away, built-in issue tracker, message queue, Sunday digest, interactive RSVP buttons
- **Phase 3 — Polish**: Sefaria parsha prompts, holiday (Erev Chag) handling, analytics, retry/alerting
- **Phase 4 — Future**: grocery APIs, travel mode, multi-household

Full plan with timelines and issue lists: [`ROADMAP.md`](ROADMAP.md).

## Security & privacy

Secrets live in `.env` (git-ignored) locally and GitHub Actions Secrets in CI. Inbound webhooks are HMAC-validated (`X-Twilio-Signature`, constant-time compare). Guest data stays in a private Notion workspace; message bodies aren't logged beyond RSVP parsing. See the checklist in [`docs/SETUP.md`](docs/SETUP.md).

## License

MIT — see [`LICENSE`](LICENSE).
