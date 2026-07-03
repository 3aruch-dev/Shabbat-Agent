# Phase 2 system design — Automation

**Scope**: Gmail auto-away, Linear blocking, post-Havdalah message queue, Sunday digest, interactive RSVP buttons.
**Status**: Design — ready for implementation
**Builds on**: Phase 1 (see [`ARCHITECTURE.md`](ARCHITECTURE.md)); the trigger → context → workflow pattern and all Phase 1 invariants (zero deps, dry-run at client layer, self-gating crons) carry over unchanged.

> **Revision note**: the Linear integration described below (§3.2, FR2) was implemented and later **replaced by a built-in Notion-backed issue tracker** (`src/api/issues.js`) to keep the project independent of employer tooling. The Friday step is now an open-issues snapshot (nothing to mute — the tracker doesn't push), and the digest reads tracker updates. Linear sections are retained for the historical record.

---

## 1. Requirements

### Functional

| ID | Requirement | Trigger |
|----|-------------|---------|
| FR1 | Enable Gmail vacation responder for the Shabbat window; disable after | Fri (see §3.1 for *when*) / Sat post-Havdalah |
| FR2 | Label assigned Linear issues `Shabbat` + pause notifications; restore after | Fri candles − 2h / Sat post-Havdalah |
| FR3 | Send every Notion `Message Queue` item with Status = Queued after Havdalah, staggered, marking Sent/Failed | Sat Havdalah + 15 min |
| FR4 | Aggregate unread Gmail + Linear updates from the Shabbat window into a digest; flag urgent items; send via WhatsApp | Sun 08:30 build, 09:00 send |
| FR5 | Guest invitations carry Yes/No/Maybe quick-reply buttons; button taps update RSVPs | inbound webhook |
| FR6 | **No outbound message may be sent during the Shabbat window** (candles → Havdalah + 15), regardless of which workflow misbehaves | invariant, all workflows |

### Non-functional

- **Reliability over features**: target is 52 consecutive unattended weeks (roadmap metric). A missed unset (stuck auto-responder) is worse than a missed set.
- **Scale**: 1 user, ~5 guests, ~10 queue items/week, ~50 digest items/week. Every design choice may trade throughput away for simplicity.
- **Cost**: ≤ $10/month (Twilio only; Gmail/Linear/Notion/Actions free at this volume).
- **Idempotency**: GitHub cron can fire late, twice (re-run), or not at all; every workflow must tolerate all three.
- **Constraints**: zero runtime dependencies stays; GitHub Actions remains the only scheduler (UTC, up to ~10 min late, schedules auto-disabled after 60 days of repo inactivity); no always-on server except the optional webhook host.

---

## 2. High-level design

No new components — three new self-gating crons and two OAuth'd API clients:

```
GitHub Actions (cron, UTC)
  Fri */15 05-17   shutdown-trigger   → digital-shutdown   (gate: candles−120 ∈ window)
  Sat */15 14-21   reopen-trigger     → message-queue      (gate: havdalah+15 ∈ window)
  Sun 05:30        digest-trigger     → digest-generator   (fixed time, self-contained)
        │
        ▼
  buildContext() ── Hebcal ──┬─ gmail.js    (OAuth2 refresh-token → vacation settings)
                             ├─ linear.js   (GraphQL, API key)
                             ├─ notion.js   (Away Status, Message Queue, Digests)
                             └─ twilio.js   (unchanged; + Content API templates for buttons)
```

The Saturday reopen job does FR1-unset + FR2-restore + FR3-queue in one workflow run (they share the "Shabbat is over" gate); Sunday digest is separate because its time is fixed, not Havdalah-anchored.

**Shabbat guard (FR6)** *(implemented)*: `src/utils/shabbat-guard.js` + enforcement inside `Messenger.#post` — the same layer that enforces dry-run. If `now ∈ [candleLighting, havdalah + 15m)`, a live send throws (and `sendToContact` will not "fall back" around it); dry-run warns but still logs. The reopen job, which runs at the window boundary, opts out via `allowDuringShabbat`. Notion writes are deliberately **not** guarded: they are passive data capture — a non-observant guest RSVPing on Saturday should be recorded, not dropped; FR6 is about outbound intrusions. Defense in depth: even a buggy cron expression can't message anyone on Shabbat.

---

## 3. Deep dives

### 3.1 Gmail auto-responder (FR1)

**Auth**: OAuth2 installed-app flow, done once locally via a helper script (`scripts/gmail-auth.js`) that prints a refresh token; `GMAIL_CLIENT_ID/SECRET/REFRESH_TOKEN` go into Actions secrets. Runtime: exchange refresh token → access token (1 fetch), then:

```
PUT https://gmail.googleapis.com/gmail/v1/users/me/settings/vacation
{ enableAutoReply, responseSubject, responseBodyPlainText,
  startTime: <candles epoch ms>, endTime: <havdalah+15 epoch ms> }
```

**Key decision — set early, not exactly on time.** Gmail's vacation setting takes `startTime`/`endTime` and enforces the window server-side. So we do *not* need a precise candles−2h trigger: the **Friday noon reminder run also PUTs the vacation window** for that evening. Idempotent (PUT), and a late/missed Actions run at 16:00 no longer risks a working auto-responder. The Saturday reopen job PUTs `enableAutoReply: false` as belt-and-braces; if that run fails, `endTime` already expired the responder — **the stuck-responder failure mode is structurally impossible**.

### 3.2 Linear blocking (FR2)

**Auth**: personal API key (`LINEAR_API_KEY`), GraphQL at `https://api.linear.app/graphql`.

Friday (candles − 2h gate):
1. Query my assigned, non-completed issues (`viewer.assignedIssues`, state type ≠ completed/canceled).
2. Ensure a `Shabbat` label exists (`issueLabelCreate` if missing, cached by name).
3. `issueAddLabel` each; record the touched issue IDs in the Notion `Away Status` row (`Linear Issue IDs`, rich text JSON).

Saturday: read the IDs back from `Away Status`, `issueRemoveLabel` each, check `Linear Blocked? = false`. Storing IDs in Notion (not re-querying) means the restore is exact even if assignments changed over Shabbat. Notification muting of the label itself is a one-time manual setting in Linear preferences — documented in SETUP, not automated (Linear has no API for personal notification rules; this is the accepted gap).

### 3.3 Message queue (FR3)

Notion **is** the queue — deliberately (see trade-offs). State machine per item: `Draft → Queued → Sent | Failed`.

Processor (Saturday, gate `havdalah+15 ∈ window`):

```
items = query Message Queue where Status = "Queued"
          and (Scheduled Send Time is empty or ≤ now)
for each item (sorted by Scheduled Send Time, stagger 2 min apart):
    send via type-specific sender (Email → Gmail send API; WhatsApp → Twilio; other → skip+warn)
    on success: Status = "Sent", Sent At = now
    on failure after retries: Status = "Failed", Error = message  (item is inspectable in Notion)
```

**Delivery semantics: at-least-once.** Notion has no transactions; a crash between send and status-update duplicates that one item on re-run. At ~10 personal items/week the correct trade is a rare duplicate over lost messages. Mitigation, not prevention: status is updated immediately after each send (not batched), and the 2-min stagger bounds the blast radius of a mid-run crash to one item.

### 3.4 Sunday digest (FR4)

Collection window: `[candleLighting, now)` — computed from *last* Friday's times (Hebcal with `gy/gm/gd` of the past Friday, exposed as `fetchShabbatTimes({date})`, already supported).

- **Gmail**: `GET /messages?q=is:unread after:<candles epoch>` → fetch headers (From, Subject) per id, max 25, batched.
- **Linear**: GraphQL — issues where `updatedAt > candles` and viewer is assignee or subscriber; include latest comment snippet.
- **Urgency flags**: keyword list on subject/body head (`urgent|down|failed|error|alert|asap|prod`) + any email where I'm the only recipient. Flagged items float to the top under `⚠️ Needs attention`.
- Persist counts + rendered digest to Notion `Digests`; send WhatsApp (SMS fallback carries counts + "details in Notion" only). Truncate to ~1500 chars: top 5 emails, top 5 Linear items, `+ N more`.

Digest failure mode: if Gmail or Linear fetch fails, send the digest anyway with that section replaced by "⚠️ Gmail fetch failed — check inbox manually". A partial digest Sunday 09:00 beats a perfect one at noon.

### 3.5 Interactive RSVP buttons (FR5)

Twilio **Content API**: create one `twilio/quick-reply` template (`shabbat_invite`, variables: guest name, date, time, location) with Yes/No/Maybe buttons; requires WhatsApp template approval (one-time, ~1 day). Invitations send `ContentSid` + variables instead of `Body` when `TWILIO_CONTENT_SID_INVITE` is set — otherwise fall back to today's plain-text invite (sandbox keeps working).

Webhook: button taps arrive as `ButtonPayload`/`ButtonText` params. `parseRsvp` gains a fast path: exact payload match (`rsvp_yes|rsvp_no|rsvp_maybe`) before free-text parsing. Free-text replies ("yes but we're 3, vegetarian") continue through the existing parser — buttons and text compose.

### 3.6 Retry policy (all clients)

New `src/utils/retry.js`: `withRetry(fn, {attempts: 3, baseMs: 1000})` — exponential backoff + jitter, retry on network errors and 429/5xx, never on 4xx (except 429). Wraps every outbound call in gmail/linear/twilio/notion clients. Budget: worst case ~7s added per call, irrelevant at this volume.

---

## 4. Reliability & operations

| Risk | Mitigation |
|------|------------|
| Actions run late (≤10 min typical) | Self-gating windows are 15 min; Gmail set-early design removes the one deadline that mattered |
| Actions run twice (manual re-run) | Idempotent PUTs (Gmail); label add/remove idempotent (Linear); queue re-run only re-sends items still `Queued` |
| Schedules auto-disabled (60-day inactivity) | Weekly digest commit? No — a monthly `keepalive.yml` that pushes an empty commit to a `keepalive` branch, documented in SETUP |
| Silent workflow failures | GitHub emails on workflow failure (default). Phase 2 adds nothing; Phase 3 adds a WhatsApp "agent failed" alert via a `failure()` job step |
| DST (IDT↔IST, ~late Oct & late Mar) | All gates anchor to Hebcal times, not wall clock; the two fixed crons (Tue prompt, Sun digest) drift ±1h — accepted, noted in workflow comments |
| Secrets rotation | Twilio token + Linear key quarterly; Gmail refresh token is long-lived, revoke via Google account page; checklist in SETUP |
| Notion outage during reopen | Queue items stay `Queued` — next cron tick (15 min) retries the whole run; Gmail unset already handled by `endTime` |

**Monitoring story stays "the Actions tab + failure emails"** — appropriate until something actually fails twice.

---

## 5. Trade-off analysis

| Decision | Chosen | Rejected | Why |
|----------|--------|----------|-----|
| Queue store | Notion DB | SQS/Upstash/Redis | Volume is ~10 items/week; Notion gives a free UI for drafting/inspecting items, which is the actual feature. At-least-once is acceptable for personal messages. Revisit if items become programmatic or >100/week. |
| Scheduler | GitHub Actions sweep + self-gating | Dynamic per-week scheduling (`repository_dispatch` computed Thu night), always-on server | Stateless beats clever: computed schedules need state + a scheduler for the scheduler. A server adds cost, patching, and a single point of failure for a system that runs 6 minutes/week. |
| Gmail timing | Set window early (Fri noon), let Google enforce | Precise candles−2h PUT | Removes the tightest timing dependency and the worst failure mode (responder stuck on). Cost: responder metadata visible in settings a few hours early — harmless. |
| Linear restore | Store touched IDs in Notion | Re-query labeled issues | Exact inverse of what we did, immune to weekend changes; also gives an audit trail in `Away Status`. |
| RSVP buttons | Twilio Content API templates w/ plain-text fallback | Meta WhatsApp Business direct | Stays inside existing Twilio account/auth; direct Meta integration is a Phase 4-sized migration with no Phase 2 payoff. |
| Digest transport | WhatsApp with truncation, full text in Notion | Email digest | The whole point is one glanceable message on the phone Sunday morning; the full archive already lives in Notion. |

---

## 6. Rollout plan

Implementation order (each step independently shippable, dry-run first — the Phase 1 pattern):

1. `retry.js` + wire into existing clients (pure win, no behavior change) — tests: fake fetch failing n times.
2. Shabbat guard in Messenger/Notion clients — tests: sends refused inside window, allowed with `afterShabbat` flag.
3. Gmail client + `scripts/gmail-auth.js`; hook the vacation PUT into Friday noon run. Soak 1 week dry-run (logs the exact PUT).
4. Linear client + Away Status recording; Saturday reopen workflow (unset + restore only).
5. Message queue processor into the reopen workflow. Test with 2 real queued items on a weekday via `workflow_dispatch --force`.
6. Digest generator + Sunday cron. Soak: compare digest against inbox manually for 2 Sundays.
7. RSVP buttons last (needs template approval lead time — submit the template at step 1).

**Success criteria** (from ROADMAP Phase 2): all 5 crons fire on schedule 4 consecutive weeks; auto-responder set/unset verified; 0 queue losses; digest every Sunday; RSVPs via buttons land in Notion.

## What to revisit as it grows

- **Multi-household / >1 user**: Notion-as-queue and phone-suffix guest matching both break; that's the point to introduce a real datastore and per-user config.
- **Webhook hosting**: if button RSVPs become the norm, promote the webhook from ngrok/VPS to a Cloudflare Worker (the handler is already a pure function).
- **Holiday weeks (Erev Chag)**: Phase 3 — the gates must anchor to holiday candle-lighting items Hebcal already returns; the self-gating design needs no structural change, only item selection.
