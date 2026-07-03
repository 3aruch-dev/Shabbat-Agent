# Shabbat Agent – Detailed Specification

**Version**: 1.0  
**Last Updated**: July 3, 2026  
**Owner**: Baruch  
**Status**: In Design

---

## 1. Executive Summary

The **Shabbat Agent** is an autonomous scheduling, meal-planning, and coordination system that orchestrates preparation for Shabbat and automates post-Shabbat catch-up. It integrates real-time halachic times (candle lighting, Havdalah) with meal planning, guest coordination, and digital hygiene (auto-away messages, content queuing, message digests).

The agent communicates via **Slack**, **Telegram**, or **SMS** (user-selectable or multi-channel), runs on a scheduled trigger model, and is backed by Notion as the primary data store.

---

## 2. System Goals

1. **Reduce friction** of Shabbat preparation—automate task generation, reminders, and coordination
2. **Prevent digital intrusion** during Shabbat—auto-pause work, queue messages, set away status
3. **Facilitate social coordination**—streamline guest invitations, dietary tracking, contribution assignments
4. **Capture learning moments**—integrate Torah portion, Hebrew vocabulary, discussion prompts
5. **Post-Shabbat clarity**—digest messages, summarize what happened, debrief what worked

---

## 3. Scope

### In Scope (MVP)
- Shabbat time automation (candle lighting, Havdalah)
- Meal plan generation from recipe database
- Weekly prep checklist with time-anchored reminders
- Guest invitation & dietary tracking
- Auto-away messages (Slack, Gmail, Linear)
- Post-Shabbat message digest
- Weekly parsha summary & discussion prompts

### Out of Scope (Future)
- Grocery delivery automation / price optimization
- Full calendar sync with conflicts/availability
- Voice-based interaction or smart home integration
- Recipe nutrition/calorie tracking
- Financial tracking (who paid for what)
- Multi-household coordination

---

## 4. User Personas & Workflows

### Primary User: Baruch
- Location: Tel Aviv (Florentin/Shapira)
- Observance level: Shabbat-keeping (digital sabbatical from Sat morning to Sat evening)
- Social: Hosts occasional Shabbat dinners, invites friends
- Technical: Comfortable with APIs, data pipelines, automations
- Tools: Google Calendar, Notion, Slack, Linear (work), Gmail
- Pain points:
  - Last-minute meal planning
  - Forgetting to set away on work tools
  - Coordinating guests / tracking RSVPs
  - Missing important messages during Shabbat (caught on Sunday morning)
  - Wasting time on repetitive prep tasks

### Guest/Attendee (Secondary)
- Receives invitation via Slack/Telegram/SMS
- Submits dietary preferences and RSVP
- Gets reminder of time/location

---

## 5. Core Features

### 5.1 Shabbat Time Management

**Purpose**: Anchor all prep and automation to actual halachic times in your location.

**Data Source**:
- **Hebcal API** (https://www.hebcal.com/home/developer) – free, no auth
  - Returns Shabbat start (candle lighting) and end (Havdalah) times for Tel Aviv
  - Timezone: Asia/Jerusalem

**Stored In**: Notion database `Shabbat Times` (calculated weekly)
- `Week` (date range)
- `Candle Lighting` (datetime)
- `Havdalah` (datetime)
- `Torah Portion` (parsha name)

**Automations Triggered**:
- T-5 days (Tuesday): "Prep week starts"
- T-1 day (Friday 12pm): "Final 24 hours"
- T-0 (Friday, Candle Lighting - 2 hours): "Go mode" (set away, lock Notion)
- T+1 (Saturday evening, Havdalah + 15min): "Unlock" (unqueue messages, generate digest)

---

### 5.2 Meal Planning

**Purpose**: Generate weekly Shabbat menu from recipe library, linked to shopping list and guest count.

**Data Structure**:

#### Notion Database: `Recipes`
- `Recipe Name` (title)
- `Category` (Appetizer, Main, Side, Dessert, Bread)
- `Dietary Tags` (Vegetarian, Vegan, Gluten-Free, Meat-Free, Dairy-Free, etc.)
- `Prep Time (min)` (number)
- `Cook Time (min)` (number)
- `Ingredients` (rich text or link to separate `Ingredients` table)
- `Instructions` (rich text)
- `Yield` (servings)
- `Notes` (Shabbat-specific tips, make-ahead notes)
- `URL` (optional link to original recipe)

#### Notion Database: `Meal Plans`
- `Week` (date range, e.g., "July 7–14, 2026")
- `Appetizer Recipe` (relation to `Recipes`)
- `Main Recipe` (relation to `Recipes`)
- `Side Recipe(s)` (multi-relation to `Recipes`)
- `Dessert Recipe` (relation to `Recipes`)
- `Bread` (Challah or store-bought?)
- `Guest Count` (number, default 2)
- `Dietary Restrictions` (multi-select: list any restrictions for guests this week)
- `Shopping List` (rollup: auto-aggregate ingredients from linked recipes)
- `Prep Checklist` (rollup: auto-generate time-anchored tasks)
- `Status` (Draft, Finalized, In Progress, Complete)

#### Notion Database: `Ingredients`
- `Ingredient Name` (title)
- `Category` (Produce, Proteins, Dairy, Pantry, etc.)
- `Quantity` (number, e.g., 2)
- `Unit` (cups, grams, tbsp, whole, etc.)
- `Notes` (e.g., "fresh basil, torn")

**Workflow**:
1. **Tuesday 10am**: Agent prompts Baruch in Slack/Telegram/SMS: "Plan this week's Shabbat dinner?"
2. Baruch selects:
   - Number of guests (defaults to 2)
   - Dietary restrictions to accommodate
   - Any preferences ("something quick," "vegetarian," etc.)
3. Agent:
   - Queries `Recipes` DB filtered by dietary tags
   - Suggests a menu (or lets Baruch customize)
   - Creates entry in `Meal Plans` table
   - Aggregates ingredients → shopping list
4. **Friday morning**: Agent sends shopping list via Slack/SMS with formatted checklist

---

### 5.3 Prep Checklist & Time-Anchored Reminders

**Purpose**: Generate a Friday task list anchored to actual Shabbat time, with smart reminders.

**Data Structure**:

#### Notion Database: `Prep Tasks`
- `Task` (title, e.g., "Set table")
- `Category` (Kitchen, Household, Digital, Social)
- `Anchor Time` (relative to Candle Lighting: -480min = 8 hours before, -60min = 1 hour before, etc.)
- `Duration (min)` (estimate)
- `Depends On` (relation to other tasks, e.g., "Cooking done" → "Set table")
- `Notes` (context, tips)
- `Meal Plan` (relation, so tasks scale with menu complexity)
- `Status` (Open, In Progress, Done)

**Default Checklist Template** (scaled by guest count and menu):
| Task | Category | Anchor | Duration | Notes |
|------|----------|--------|----------|-------|
| Review recipes & mise en place | Kitchen | -480 | 30 | Print or pull recipes |
| Shop for groceries | Kitchen | -360 | 60 | Use shopping list from Meal Plan |
| Prep vegetables | Kitchen | -240 | 60 | Chop, wash, store |
| Start cooking main dish | Kitchen | -180 | 120 | Follow recipe timing |
| Set table | Household | -120 | 30 | Candles, challah cover, etc. |
| Shower/get ready | Personal | -90 | 30 | Be ready before candle lighting |
| Light candles (or prep for auto-light reminder) | Digital/Spiritual | -5 | — | Final checkpoint |

**Reminder System**:

Triggered via scheduled job (cron, GitHub Actions, or Slack Workflow):
- **Friday 12pm**: "4 hours to Shabbat. Checklist:" [list remaining tasks]
- **Candle Lighting - 2 hours**: "Prep mode activated. Turn off work notifications, set away. Cook now."
- **Candle Lighting - 30 min**: "30 minutes. Light candles at [HH:MM]."
- **Candle Lighting - 5 min**: "Candles in 5 minutes. See you after Havdalah."

**Messaging Channels**:
- **Primary**: User-selected (Slack, Telegram, SMS)
- **Fallback**: Email (for non-urgent info like shopping list)

---

### 5.4 Guest Coordination

**Purpose**: Manage invitations, RSVPs, dietary tracking, and contribution assignments.

**Data Structure**:

#### Notion Database: `Guests`
- `Name` (title)
- `Contact` (email, phone, Slack handle)
- `Preferred Channel` (Slack, Telegram, SMS, Email)
- `Dietary Restrictions` (multi-select)
- `Food Allergies` (rich text)
- `Plus One?` (checkbox)
- `Notes` (e.g., "doesn't eat fish")

#### Notion Database: `Invitations`
- `Week` (date, relation to `Shabbat Times`)
- `Guest List` (multi-relation to `Guests`)
- `Invitation Sent?` (checkbox, auto-checked when sent)
- `Invitation Sent Date` (date, auto-filled)
- `RSVPs` (relation to `RSVPs`, read-only rollup)
- `Guest Count` (rollup: count of confirmed RSVPs)
- `Dietary Summary` (rollup: aggregate all dietary restrictions from RSVPs)

#### Notion Database: `RSVPs`
- `Guest` (relation to `Guests`)
- `Week` (relation to `Shabbat Times`)
- `Status` (Invited, Confirmed, Declined, Maybe, No Response)
- `Dietary Restrictions` (multi-select, specific to this week)
- `Bringing` (text, e.g., "wine," "dessert")
- `Response Date` (date, auto-filled when status updated)
- `Notes` (last-minute changes)

**Workflow**:

1. **Tuesday 10am**: Agent asks Baruch: "Invite anyone this week?" → list suggestions based on past guests
2. Baruch selects guests or types names
3. Agent:
   - Creates entries in `Invitations` and `RSVPs`
   - Sends invitation via preferred channel:
     - **Slack**: Formatted message with inline RSVP buttons (if using Slack API)
     - **Telegram**: Message with inline keyboard (Confirm/Decline/Maybe)
     - **SMS**: "Hi [Name], Baruch invites you to Shabbat [Date] at [Time]. Dietary restrictions? Reply: Yes/No/Restrictions"
   - Logs timestamp in `Invitation Sent Date`
4. **Guest responds** → `RSVP` record updated
5. **Thursday evening**: Agent sends Baruch summary: "[X] confirmed, [Y] no response, [Z] declined"
6. **Friday 6am**: Agent sends Baruch final guest count and dietary summary

---

### 5.5 Digital Hygiene & Auto-Away

**Purpose**: Prevent work interruption during Shabbat; queue messages to send afterward.

**Integrations**:
- **Gmail**: Auto-responder ("I'm observing Shabbat. Back Sunday.")
- **Linear**: Block calendar, pause notifications
- **WhatsApp**: Set status message ("🕯️ Shabbat Shalom – Back after Havdalah")
- **Google Calendar**: Block Shabbat time (unavailable)

**Data Structure**:

#### Notion Database: `Away Status`
- `Week` (date range)
- `Candle Lighting` (datetime, from `Shabbat Times`)
- `Havdalah` (datetime, from `Shabbat Times`)
- `Away Set?` (checkbox, auto-checked when automation runs)
- `Slack Away?` (checkbox)
- `Gmail Responder?` (checkbox)
- `Linear Blocked?` (checkbox)
- `Back Online Time` (datetime, auto-filled = Havdalah + 15 min)

#### Notion Database: `Message Queue`
- `Type` (Email, Slack Post, Twitter, LinkedIn, etc.)
- `Channel/Recipient` (specific Slack channel, email address, social platform)
- `Content` (rich text or markdown)
- `Media` (optional image URL or file)
- `Scheduled Send Time` (datetime, defaults to Havdalah + 30 min)
- `Status` (Draft, Queued, Sent, Failed)
- `Created Date` (date, auto-filled)

**Workflow**:

1. **Thursday evening**: Baruch creates draft posts/emails in `Message Queue` for things he wants to share *after* Shabbat (e.g., LinkedIn update, work announcement)
2. **Friday, Candle Lighting - 2 hours**: Agent automation:
   - Set Slack status to away + emoji
   - Activate Gmail auto-responder
   - Add "Shabbat" label to Linear tasks (pause notifications)
   - Mark `Away Status` as active
3. **Saturday evening, Havdalah + 15 min**: Agent automation:
   - Unset away on Slack, restore normal status
   - Disable Gmail responder
   - Unpause Linear notifications
   - Process all items in `Message Queue` with `Status` = "Queued"
   - Send queued messages/posts (staggered over next 30 min to avoid spam)
   - Mark `Message Queue` items as "Sent"

---

### 5.6 Message Digest & Post-Shabbat Catch-Up

**Purpose**: Summarize work/personal messages missed during Shabbat so Baruch can catch up efficiently.

**Data Collection**:
- Slack: Fetch all messages from channels Baruch is in, DMs, mentions (via Slack API)
- Email: Fetch unread emails received during Shabbat window (via Gmail API)
- Linear: Fetch any updates/comments on assigned issues (via Linear API)

**Data Structure**:

#### Notion Database: `Digests`
- `Week` (date range)
- `Period` (e.g., "Saturday-Sunday")
- `Slack Messages` (count, rich text summary)
- `Emails Received` (count, rich text summary)
- `Linear Updates` (count, rich text summary)
- `Urgent Items Flagged?` (checkbox)
- `Generated Date` (date, auto-filled)
- `Content` (rich text: full digest)

**Digest Format** (sent Sunday morning 9am via WhatsApp):

```
📋 *Shabbat Digest – Week of July 7, 2026*

*📧 Email* (7 unread)
• [URGENT] S3 bucket misconfiguration alert
• Client feedback on Managed Dub API (from clients@)
• Flight confirmation for Cannes (from Ryanair)

*⚙️ Linear*
• LIN-342: Subtitle format conversion – @alex commented
• LIN-156: AWS NAT Gateway review – awaiting your input
• LIN-201: Managed Dub SSC format – review when ready

*💬 Direct Messages* (if anyone reached out via WhatsApp)
• David: "Can we call Monday 10am?"
• Sarah: "PR on sse-subtitle-export ready for review"

*Next Steps*:
1. Review PR on sse-subtitle-export
2. Respond to David's call request
3. Check S3 bucket (may need immediate attention)
```

**Workflow**:
1. **Saturday, Havdalah + 15 min**: Agent collects all messages/notifications from Email, WhatsApp, Linear
2. **Sunday 8:30am**: Agent compiles digest, flags urgent items (keywords: "urgent," "error," "down," mentions, direct messages)
3. **Sunday 9am**: Agent sends digest via WhatsApp (or SMS if preferred)
4. Baruch reads digest, triages work for the week ahead

---

### 5.7 Torah Portion & Learning

**Purpose**: Provide weekly Torah insight and discussion prompts for the Shabbat table.

**Data Source**:
- **Hebcal API**: Returns parsha name for each week
- **Optional external source**: Sefaria API (https://www.sefaria.org/api) for text/commentary

**Data Structure**:

#### Notion Database: `Torah Portions`
- `Week` (date range)
- `Parsha Name` (Hebrew + English, e.g., "Parashat Balak")
- `Torah Reference` (Deuteronomy X:Y–Z)
- `Theme Summary` (1-2 sentence summary)
- `Key Verses` (3-5 important verses)
- `Discussion Prompts` (3-5 questions for Shabbat table)
- `Commentary Highlights` (rich text: Rashi, Maimonides, modern takes)
- `Source Links` (Sefaria links if available)

**Content Template**:

```
🕯️ **Parashat Balak** – Week of July 7, 2026

**Portion**: Numbers 22:2 – 25:9

**Theme**: Prophecy, blessing, and the power of words. Balak seeks to curse Israel but Balaam finds himself blessing them instead.

**Key Verses**:
• "How goodly are thy tents, O Jacob, thy dwellings, O Israel!" (Num 24:5)
• "There is no augury in Jacob, neither is there any divining in Israel" (Num 23:23)

**Discussion Prompts for Your Table**:
1. Balaam sees blessing where others see curse. What does this teach us about perspective?
2. The donkey speaks before Balaam does. What's the significance of a "dumb" animal showing wisdom?
3. How do we use our words—to bless or curse others?
4. Balak pays for a curse, but Balaam gives blessings instead. What's the spiritual economics here?
5. Can we be compelled to do something against our will? Balaam seems willing but prevented.

**Deeper Dive** (optional):
• Maimonides: Balaam represents the gentile prophetic tradition
• Rashi: The donkey's speech parallels Bilaam's inner conflict
• Modern: Toxic positivity vs. genuine blessing—are all blessings equal?
```

**Workflow**:
1. **Tuesday 10am**: Agent fetches this week's parsha from Hebcal, pulls commentary from Sefaria (or curated notes)
2. **Wednesday**: Agent creates entry in `Torah Portions` database
3. **Friday 2pm**: Agent sends parsha summary + discussion prompts via Slack/SMS, with the message: "Share at your Shabbat table if you like!"
4. **Sunday**: Baruch (optionally) logs which prompts sparked good discussion in `Torah Portions` → `Feedback` field (for future curation)

---

## 6. Technical Architecture

### 6.1 Tech Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Scheduling** | GitHub Actions (cron) or AWS Lambda | Reliable, free/cheap, easy to configure |
| **Orchestration** | Claude Code or Node.js script | Language-agnostic, can call APIs and MCP servers |
| **Data Store** | Notion (via MCP server) | Central hub, relational queries, UI for manual edits |
| **External APIs** | Hebcal (Shabbat times), Sefaria (optional) | Free, no auth, lightweight |
| **Messaging** | WhatsApp API (Twilio or Meta Business), Twilio SMS | Universal accessibility (WhatsApp + SMS fallback), no registration required |
| **Calendar** | Google Calendar API | Time blocking for prep, Shabbat unavailability |
| **Work Tools** | Linear API (for blocking), Gmail API (for auto-responder) | Existing integrations |

### 6.2 Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│ Scheduled Trigger (GitHub Actions, cron)                        │
│ • Tuesday 10am (Meal Planning)                                  │
│ • Friday 12pm, 2h before, 30min before (Reminders)             │
│ • Saturday evening (Message Queue, Digest)                      │
└──────────────┬──────────────────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────────────┐
│ Claude Code / Node.js Agent Script                              │
│ • Fetch Shabbat times (Hebcal API)                             │
│ • Query Notion databases (MCP: Recipes, Meal Plans, Guests)    │
│ • Generate messages, checklists, digests                        │
│ • Format and send via Slack/Telegram/SMS                        │
└──────────────┬──────────────────────────────────────────────────┘
               │
        ┌──────┴──────┬──────────┬──────────────┐
        ▼             ▼          ▼              ▼
    ┌────────┐  ┌──────────┐ ┌──────┐ ┌──────────┐
    │ Notion │  │ WhatsApp │ │Google│ │   SMS    │
    │  MCP   │  │   API    │ │  Cal │ │ (Twilio) │
    └────────┘  └──────────┘ └──────┘ └──────────┘
```

### 6.3 API Integration Details

#### Hebcal API (Shabbat Times)
```
GET https://www.hebcal.com/api/holidays?year=2026&month=7&tz=Asia/Jerusalem&nofirefox=1&json=1

Response:
{
  "items": [
    {
      "title": "Candle lighting",
      "date": "2026-07-03T17:51:00+03:00",
      "category": "candles"
    },
    {
      "title": "Havdalah",
      "date": "2026-07-04T18:50:00+03:00",
      "category": "havdalah"
    }
  ]
}
```

#### WhatsApp API (Twilio)

**Simple Text Message**
```
POST https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json

{
  "From": "whatsapp:+972512345678",
  "To": "whatsapp:+972587654321",
  "Body": "🍽️ Time to plan Shabbat dinner!\n\nHow many guests? (reply with a number)\nAny dietary needs? (e.g., vegetarian)"
}
```

**Interactive Message with Buttons**
```
POST https://conversations.twilio.com/v1/Conversations/{ConversationSid}/Messages

{
  "Body": "Will you join us for Shabbat?",
  "Attributes": {
    "buttons": [
      { "title": "Yes ✅", "id": "yes" },
      { "title": "No ❌", "id": "no" },
      { "title": "Maybe 🤔", "id": "maybe" }
    ]
  }
}
```

**Two-Way Message Handling (Webhook)**
```
POST {your-webhook-url}

{
  "MessageSid": "SMxxxxxxxxxx",
  "From": "whatsapp:+972587654321",
  "Body": "Yes, I'm coming! I'm vegetarian",
  "To": "whatsapp:+972512345678"
}

// Agent parses response and updates RSVP in Notion
```

#### SMS API (Twilio)

**Simple SMS Message**
```
POST https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json

{
  "From": "+972512345678",
  "To": "+972587654321",
  "Body": "🍽️ Shabbat this Friday at 6pm. How many guests? (Reply with number)"
}
```

**SMS Two-Way Handling (Webhook)**
```
POST {your-webhook-url}

{
  "MessageSid": "SMxxxxxxxxxx",
  "From": "+972587654321",
  "Body": "Yes, 2 people. We're vegetarian.",
  "To": "+972512345678"
}

// Agent parses and updates RSVP
```

**SMS Constraints**:
- Max 160 characters per message (or 71 for SMS with emoji)
- No rich formatting, images, or buttons
- Plain text only
- Two-way via webhooks (replies sent to your endpoint)

#### Gmail API (Auto-Responder)
```
PATCH https://www.googleapis.com/gmail/v1/users/me/settings/vacation

{
  "enableAutoReply": true,
  "responseSubject": "I'm observing Shabbat",
  "responseBodyPlainText": "I'm offline for Shabbat. Back Sunday morning.",
  "restrictToContacts": false,
  "restrictToDomain": false,
  "startTime": "1656864600000",
  "endTime": "1656951000000"
}
```

#### Linear API (Block Calendar, Pause Notifications)
```
GraphQL mutation:
mutation UpdateCycle {
  cycleUpdate(id: "...", input: { paused: true }) {
    cycle { id paused }
  }
}

Or simpler: Just add a "SHABBAT" label to issues and mute that label.
```

---

## 7. Database Schema

### Notion Tables (Summary)

| Table | Purpose | Key Fields |
|-------|---------|-----------|
| `Shabbat Times` | Halachic times for each week | Week, Candle Lighting, Havdalah, Torah Portion |
| `Recipes` | Shabbat-approved meal database | Name, Category, Prep Time, Ingredients, Dietary Tags |
| `Meal Plans` | Weekly menu + shopping list | Week, Recipes (relations), Guest Count, Status |
| `Ingredients` | Ingredient library | Name, Category, Quantity, Unit |
| `Prep Tasks` | Prep checklist templates | Task, Category, Anchor Time, Duration |
| `Guests` | Contact list | Name, Contact, Dietary Restrictions, Channel |
| `Invitations` | Weekly invitation tracking | Week, Guest List, Status, RSVP Count |
| `RSVPs` | Individual guest responses | Guest, Week, Status, Dietary Restrictions |
| `Away Status` | Digital hygiene automation | Week, Away Set?, WhatsApp/Gmail/Linear flags |
| `Message Queue` | Posts/emails to send after Shabbat | Type, Content, Scheduled Time, Status |
| `Digests` | Weekly catch-up summaries | Week, Email/WhatsApp/Linear summaries, Content |
| `Torah Portions` | Weekly learning | Week, Parsha, Theme, Discussion Prompts |

---

## 8. Messaging Strategy

### Multi-Channel Support (WhatsApp + SMS)

**WhatsApp** (Primary)
- Rich formatting (text, emojis, media)
- Interactive buttons for RSVP (via Twilio Conversations)
- Two-way conversations (guests reply directly)
- No registration required in Israel
- ~95% of Israelis have WhatsApp
- Works on any smartphone

**SMS** (Fallback & Accessibility)
- Universal (works everywhere, no internet required)
- Plain text, maximum 160 characters per message
- Two-way replies (guests text back)
- Better for time-critical reminders
- Ideal for elderly guests or those without WhatsApp
- Slightly higher cost per message

**Strategy**:
- **Primary channel**: User selects WhatsApp or SMS preference for each contact
- **Fallback**: If WhatsApp delivery fails, retry via SMS
- **Guest preference**: Store in `Guests` table (`Preferred Channel`)
- **Cost**: Use Twilio pricing (~$0.05-0.15 per message depending on type)

### Message Tone & Timing

| Message Type | Tone | Channel | Timing |
|--------------|------|---------|--------|
| Meal plan prompt | Casual, friendly | Primary (WhatsApp/SMS) | Tue 10am |
| Guest invitation | Warm, details-focused | Guest's preferred channel | Tue afternoon |
| Prep reminders | Encouraging, actionable | Primary | Fri 12pm, 2h before, 30min before |
| "Go time" alert | Energetic, final | Primary | Candle Lighting - 2h |
| Shabbat digest | Organized, scannable | Primary | Sun 9am |
| Parsha summary | Educational, reflective | Primary | Fri 2pm |

### Message Formatting Guidelines

**WhatsApp** (Rich Formatting):
- Use emojis: 🍽️, 🕯️, ✅, ❌, 🤔
- Bold text: `*bold*`
- Italic: `_italic_`
- Code: ` ```code``` `
- Bullet points with •
- Keep messages under 1000 characters for readability
- Include images/documents as media attachments

**SMS** (Plain Text Only):
- Maximum 160 characters
- Use emoji sparingly
- No line breaks (or only 1-2)
- Use abbreviations: "Sat," "RSVP," "veg" (vegetarian)
- Numbers and clear instructions

---

## 9. User Flows

### Flow 1: Weekly Meal Plan (Tue 10am–Fri 6am)

```
Agent: "Plan this week's Shabbat dinner?"
↓
Baruch: Selects guests, dietary preferences, or says "Suggest something"
↓
Agent: Queries Recipes DB, suggests menu
↓
Baruch: Approves or tweaks menu
↓
Agent: Creates Meal Plan entry, aggregates ingredients
↓
Friday 6am: Agent sends shopping list as formatted checklist
↓
Baruch: ✓ Shop, prep, cook
```

### Flow 2: Guest Coordination (Tue afternoon–Thu evening)

```
Agent: "Invite [Guest suggestions based on past invites]?"
↓
Baruch: Selects guests
↓
Agent: Sends invitation via guest's preferred channel (Slack/Telegram/SMS)
  Format: "Hi [Name], Baruch invites you to Shabbat [Date] at [Time]. 
           Dietary restrictions? Please reply."
↓
Guest: Responds "Yes," "No," or "Yes, I'm vegetarian"
↓
RSVP record updated in Notion
↓
Thursday evening: Agent sends Baruch summary (X confirmed, Y pending)
↓
Friday 6am: Final guest count + dietary summary sent to Baruch
```

### Flow 3: Digital Shutdown & Message Queuing (Fri 2h before–Sat evening)

```
Friday 2pm: Baruch queues any messages in Message Queue DB
  (LinkedIn post, work update, personal email)
↓
Friday 4pm (Candle Lighting - 2h): Agent automation runs:
  • Set Slack away + status
  • Activate Gmail auto-responder
  • Add "Shabbat" label to Linear (silence notifications)
  • Lock Notion (prevent accidental edits)
↓
Saturday evening Havdalah + 15min: Agent automation runs:
  • Unset Slack away
  • Disable Gmail responder
  • Unlock Notion
  • Process Message Queue: send all "Queued" items (staggered)
  • Collect Slack/Email/Linear messages from Shabbat window
  • Compile digest
↓
Sunday 9am: Digest sent to Baruch
```

### Flow 4: Post-Shabbat Catch-Up (Sun 9am)

```
Sunday 8:30am: Agent fetches:
  • Slack messages from all channels, DMs, mentions
  • Unread emails (Gmail)
  • Linear issue updates/comments
↓
Agent compiles digest with sections:
  • Slack (by channel, flagged mentions)
  • Emails (urgent first, then by sender)
  • Linear (assigned to me, commented on)
↓
9am: Agent sends digest via Slack/Telegram/SMS
↓
Baruch reads, triages, responds to urgent items
```

---

## 10. Implementation Roadmap

### Phase 1: MVP (Weeks 1–4)
- [ ] Notion database setup (Shabbat Times, Recipes, Meal Plans, Prep Tasks)
- [ ] Hebcal API integration (fetch weekly times)
- [ ] Meal plan generation logic
- [ ] Basic Slack/SMS integration (send messages, receive RSVPs)
- [ ] Prep checklist + time-anchored reminders
- [ ] Manual auto-away (user sets status before Shabbat)

**Deliverable**: Baruch can plan a meal, invite guests, get reminders, and catch up after Shabbat.

### Phase 2: Automation & Refinement (Weeks 5–8)
- [ ] Scheduled GitHub Actions triggers (cron jobs)
- [ ] Automated Slack/Gmail status management
- [ ] Message Queue (post Shabbat)
- [ ] Digest generation (Slack/Email/Linear aggregation)
- [ ] Guest RSVP form (Telegram inline keyboard or Slack modal)

**Deliverable**: Agent runs autonomously Tue–Sun; Baruch only interacts via Slack/SMS.

### Phase 3: Learning & Polish (Weeks 9–12)
- [ ] Torah Portion integration (Sefaria API, discussion prompts)
- [ ] Notion UI refinement (templates, views, filters)
- [ ] Error handling & edge cases (holidays, time zone issues)
- [ ] Analytics (what meals worked, which guests came, engagement)
- [ ] Guest self-service (dietary form, RSVP directly to Notion)

**Deliverable**: Full-featured system with learning component; polished UX.

### Phase 4: Expansion (Future)
- [ ] Grocery API integration (Wolt, Zapp)
- [ ] Budget tracking (who paid for what)
- [ ] Multi-household support
- [ ] Voice reminders or smart home integration

---

## 11.5 WhatsApp & SMS Platform Setup

### WhatsApp Setup (Twilio)

1. **Create Twilio Account**
   - Sign up at https://www.twilio.com
   - Verify phone number
   - Get account credentials (Account SID, Auth Token)

2. **WhatsApp Business Phone Number**
   - Register a dedicated WhatsApp Business account
   - Use Twilio's WhatsApp integration
   - Cost: ~$1/day for sandbox, $50+/month for production

3. **Webhooks for Two-Way Messages**
   - Configure Twilio webhook to your agent endpoint
   - Receive incoming RSVP messages
   - Parse and update Notion database

4. **Rate Limits**
   - Twilio WhatsApp: 80 messages/second
   - Good for agent messaging (~2-3 per week)

5. **Testing**
   - Use Twilio Sandbox (free, 50 participants)
   - Join sandbox with specific WhatsApp message
   - Full production later

### SMS Setup (Twilio)

1. **Twilio Phone Number**
   - Purchase Israeli number (+972 prefix) or international
   - Cost: ~$1-2/month
   - Can receive and send SMS

2. **SMS Message Cost**
   - Outbound: ~$0.06-0.15 per message (Israel)
   - Inbound: Variable
   - Budget ~$5-10/month for weekly reminders

3. **Two-Way Webhooks**
   - Configure Twilio to forward incoming SMS to your endpoint
   - Agent parses guest responses (yes/no/dietary notes)
   - Updates RSVP in Notion

### Privacy & Compliance

- **Privacy**: Store only contact name + number in Notion; don't log message content
- **Compliance**: Twilio handles GDPR/CCPA compliance for messaging
- **Opt-In**: Ensure guests have opted in to messaging (get explicit consent)
- **Do Not Disturb**: Respect quiet hours (don't send reminders after 21:00 or before 08:00)

---

## 12. Edge Cases & Considerations

### Halachic Complexity
- **Time zones**: Tel Aviv is UTC+3 (winter) or UTC+2 (daylight). Handle Hebcal API's timezone correctly.
- **Holiday weeks**: Some weeks have early Shabbat (Erev Chag) or late (Chol Hamoed). Hebcal marks these.
- **Ambiguity**: Some guests observe Havdalah differently (end of stars, 42 min after sunset, etc.). Add preference field to `Guests` table.

### Privacy & Security
- **API keys**: Store Twilio/Gmail/Linear tokens in environment variables, never hardcode.
- **Guest data**: GDPR-consider—don't log full dietary info or messages in plain text. Notion should be private (invite-only).
- **Message queue**: Ensure queued messages aren't lost if agent crashes. Add retry logic.
- **WhatsApp encryption**: End-to-end encrypted by default; no additional security needed.

### Data Consistency
- **Recipe updates**: If a recipe's ingredients change, existing Meal Plans don't auto-update. Solution: Version recipes or add migration logic.
- **RSVP conflicts**: If Baruch deletes a guest mid-week, orphaned RSVP records remain. Solution: Add cascade delete or soft delete logic.
- **Digest accuracy**: Email/Linear APIs have rate limits. If many messages, digest may be truncated. Solution: Paginate, or archive old messages.

### Timezone Handling
- Hebcal API returns times in requested timezone (Asia/Jerusalem).
- Gmail/Linear/WhatsApp APIs expect UTC or local user time.
- Solution: Store all times in UTC in Notion, convert for display in WhatsApp/SMS.

### Offline-First Messaging
- If Baruch has WhatsApp/SMS turned off or in Do Not Disturb, messages still arrive (they queue on Twilio server).
- Baruch will see them once back online.
- Solution: No special handling needed; Twilio manages retries.

---

## 13. Success Metrics

1. **Usage**: Baruch uses system weekly (all 52 weeks)
2. **Meal planning**: Reduces time-to-meal-plan from ~1 hour to ~5 min
3. **Guest coordination**: 100% of RSVPs tracked, 0 dietary surprises
4. **Shabbat prep**: All Friday tasks completed on time, 0 forgotten items
5. **Digital boundary**: Gmail/Linear away status successfully set 52 weeks
6. **Post-Shabbat clarity**: Digest read, urgent items triaged within 30 min of Havdalah
7. **Engagement**: Baruch uses parsha prompts at Shabbat table ≥ 50% of weeks

---

## 14. Future Enhancements

- **Household management**: If Baruch shares meals with family/roommates, invite them to plan
- **Nutritional balance**: Auto-suggest recipes based on weekly nutritional goals
- **Cost optimization**: Price ingredients across local grocers (Yesh, Zapp, Wolt)
- **Social signals**: "Who came this week?" analytics; rank favorite guest combos
- **Travel mode**: What if Baruch is in Cannes (July 1–14)? Adjust Shabbat times for Côte d'Azur
- **Gift registry**: Track what guests bring, thank-you messages
- **Video greeting**: Record weekly parsha discussion for friends who couldn't attend

---

## 15. Appendix: Sample Message Templates

### Meal Plan Prompt (WhatsApp)
```
🍽️ *Time to plan Shabbat dinner!*

This week: Parashat Balak (July 7–13)

How many guests? (reply with number)
Any dietary needs? (e.g., veg, nut allergy)

Or just say "Surprise me!" 😊
```

### Meal Plan Prompt (SMS)
```
Shabbat dinner planning? How many guests? Any dietary restrictions? Reply: [number] + notes
```

### Guest Invitation (WhatsApp)
```
Hi Sarah! 👋

Baruch invites you to *Shabbat dinner* 🕯️

📅 *Friday, July 12 at 6:00 PM*
📍 Florentin, Tel Aviv

Will you join us?
✅ Yes
❌ No
🤔 Maybe

Any dietary restrictions or allergies? Just reply!
```

### Guest Invitation (SMS)
```
Hi Sarah! Baruch invites you to Shabbat Friday 7/12 at 6pm. RSVP? Any dietary needs? Reply yes/no/restrictions
```

### Prep Reminder (WhatsApp – 4 hours before)
```
📋 *Shabbat Prep: 4 Hours Out*

Your checklist:
✓ Shop for groceries
⬜ Prep vegetables (30 min)
⬜ Start main dish (2 hours)
⬜ Set table (30 min)
⬜ Shower/get ready (30 min)

*Candles at 5:51 PM.* You've got this! 🕯️
```

### Prep Reminder (SMS – 2 hours before)
```
Shabbat in 2 hours! Cook started? Shower done? Table set? Candles at 5:51 PM. Final prep countdown! 🕯️
```

### Shabbat Digest (WhatsApp – Sunday morning)
```
📋 *Shabbat Digest – July 7–13, 2026*

*📧 Email* (7 unread)
• [URGENT] S3 bucket alert
• Cannes flight confirmation
• Client feedback on API

*💬 Messages*
• David: "Call Monday 10am?"
• Finance team: Budget spreadsheet

*⚙️ Linear*
• LIN-342: Subtitle format (Alex commented)
• LIN-156: AWS review (needs your input)

→ Next: Review S3, reply to David, check PR
```

### Shabbat Digest (SMS)
```
Your Shabbat digest: 7 emails (S3 alert urgent), David wants call Mon 10am, 2 Linear tasks need you. Details: [link to full digest in Notion]
```

### Parsha Summary (WhatsApp – Friday afternoon)
```
🕯️ *Parashat Balak*

*Theme*: Prophecy, blessing & the power of words

*Discussion Prompt*:
Balaam sees blessing where others see curse. What does this teach us about perspective?

*Key Verse*:
"How goodly are thy tents, O Jacob" (Num 24:5)

Share at your Shabbat table if you like! 📖
```

---

## 16. Glossary

- **Hebcal**: Jewish calendar API providing halachic times
- **Parsha**: Weekly Torah portion (liturgical division)
- **Candle lighting**: Halachic start of Shabbat (Friday ~18:00)
- **Havdalah**: Ritual ending Shabbat (Saturday ~19:00)
- **MCP**: Model Context Protocol (Claude's integration framework)
- **RSVP**: Répondez S'il Vous Plaît (response requested)

---

**Document Version**: 1.0  
**Last Updated**: July 3, 2026  
**Status**: Ready for implementation  
**Next Step**: Set up Notion databases and API integrations
