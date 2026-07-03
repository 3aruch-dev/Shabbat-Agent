# Architecture

## Overview

```
┌─────────────────────────────────────────────────────────────────┐
│ GitHub Actions (cron, UTC)                                      │
│ • Tue 07:00        meal-plan-trigger      → meal-planning       │
│ • Fri */15 5-17    prep-reminders-trigger → prep-reminders      │
│ • (Phase 2) Fri    shutdown-trigger       → digital-shutdown    │
│ • (Phase 2) Sun    digest-trigger         → digest-generator    │
└──────────────┬──────────────────────────────────────────────────┘
               ▼
┌─────────────────────────────────────────────────────────────────┐
│ src/index.js  (CLI dispatch)                                    │
│   └─ src/agent.js  buildContext()                               │
│        • config (env)          • Hebcal times (this week)       │
│        • Messenger (Twilio)    • NotionClient                   │
│               ▼                                                 │
│ src/workflows/*  — one module per workflow, run(ctx, opts)      │
└──────┬───────────────┬───────────────┬──────────────────────────┘
       ▼               ▼               ▼
   Hebcal API      Notion API      Twilio API (WhatsApp/SMS)
                                       ▲
   src/webhook-server.js  ◄── Twilio inbound (guest RSVPs)
```

## Design decisions

**Zero runtime dependencies.** Node 18+ ships `fetch`, `node:test`, `node:crypto`. Every external API is called over plain REST. This removes supply-chain risk, keeps GitHub Actions runs fast (no `npm ci`), and means the repo runs anywhere Node runs.

**Context object, not globals.** `buildContext()` assembles config + clients + this week's times once; workflows are `run(ctx, opts)` functions. Tests construct fake contexts trivially.

**Pure logic, injected effects.** Anything with decision logic (menu selection, reminder gating, RSVP parsing, timezone math) is a pure function taking injected `now`/`random`/`fetchImpl`. Network clients are thin shells around them.

**Dry-run as a first-class mode.** `DRY_RUN=true` (env, `.env`, or `--dry-run`) is honored inside the Twilio and Notion clients — the lowest level — so no code path can accidentally send. Reads still pass through; writes and sends are logged. CI and all Phase 1 GitHub Actions default to dry-run until the repo variable is flipped.

**Self-gating scheduler for Friday reminders.** Candle lighting moves weekly (±3 hours across the year), but GitHub cron is fixed UTC. Instead of computing dynamic schedules or storing state, the cron fires every 15 minutes on Friday and each run asks: "does any reminder anchor fall in [now, now+15min)?" The window arithmetic (`isWithinWindow`: inclusive start, exclusive end) guarantees each of the four slots (Fri 12:00 local, T-120, T-30, T-5) fires exactly once. Stateless, idempotent, DST-proof. A sweep test in `tests/unit/prep-reminders.test.js` proves the no-double-send property across a whole Friday.

**Notion optional in Phase 1.** When `NOTION_API_KEY` is unset, recipe/guest loading falls back to `examples/*.json`, so the full pipeline is testable before any Notion setup.

**Times flow as Date objects.** Hebcal returns ISO strings with UTC offsets; they're parsed to `Date` at the boundary. Wall-clock rendering for Israel happens only at format time via `Intl` (`src/utils/time-helpers.js`). No timezone library needed; `dateAtTz` handles the IDT/IST transitions.

## Data flow per workflow

### meal-planning (Tue)
Hebcal times → recipes (Notion or samples) → `suggestMenu` (dietary filter, one per category) → `aggregateIngredients` (merge by name+unit) → Notion `Meal Plans` page → WhatsApp prompt + suggested menu to owner.

### prep-reminders (Fri, every 15 min)
Hebcal times → `dueReminders(candles, tz, now, 15)` → if empty, exit → else `remainingTasks` (template tasks whose slot hasn't passed) → formatted reminder → WhatsApp/SMS to owner.

### guest-invitations (on demand / Tue)
Guests (Notion or samples) → filter by `--guests` names or `inviteByDefault` → per-guest invitation via preferred channel with SMS fallback → pending RSVP row in Notion.

### rsvp (webhook or CLI simulation)
Inbound `{From, Body}` → `parseRsvp` (status en/he, dietary regexes, bringing, headcount) → match guest by phone suffix → update/create RSVP row → confirmation message to guest.

## Error handling (Phase 1 scope)

- All outbound HTTP (Hebcal, Twilio, Notion) is wrapped in `src/utils/retry.js`: exponential backoff + jitter on network errors and 429/5xx, never on other 4xx.
- The Shabbat guard (`src/utils/shabbat-guard.js`, Phase 2 FR6) is enforced in `Messenger.#post`: live sends inside [candles, Havdalah+15m) throw; post-Havdalah jobs opt out explicitly.
- Hebcal failure aborts the run loudly (better no message than a wrong candle time).
- WhatsApp send failure falls back to SMS per contact.
- Webhook validates Twilio signatures and never crashes the process on a bad request.
- GitHub Actions surface non-zero exits as failed runs — the Actions tab is the Phase 1 monitoring story. Retry logic and alerting are Phase 3.
