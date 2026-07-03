# Message templates

Live templates are code — [`src/utils/message-formatter.js`](../src/utils/message-formatter.js) — so they stay in sync with tests. This file shows rendered examples.

## Meal plan prompt (Tue 10:00, WhatsApp)

```
🍽️ *Time to plan Shabbat dinner!*

This week: Parashat Pinchas (Week of Friday, July 10)

How many guests? (reply with number)
Any dietary needs? (e.g., veg, nut allergy)

Or just say "Surprise me!" 😊
```

## Meal plan summary (WhatsApp)

```
🍽️ *This week's Shabbat menu*

*Appetizer*: Matbucha
*Main*: Slow-Cooked Chicken with Dates
*Side*: Roasted Root Vegetables
*Dessert*: Poached Pears in Wine
*Bread*: Classic Challah

👥 Guests: 4
🕯️ Candles: 19:31

*🛒 Shopping list*
• 8 whole Chicken thighs
• 12 whole Medjool dates
• 3 whole Sweet potatoes
…
```

## Guest invitation (WhatsApp)

```
Hi Sarah! 👋

Baruch invites you to *Shabbat dinner* 🕯️

📅 *Friday, July 10 at 19:31*
📍 Florentin, Tel Aviv

Will you join us?
✅ Yes
❌ No
🤔 Maybe

Any dietary restrictions or allergies? Just reply!
```

## Guest invitation (SMS, ≤160 chars)

```
Hi Sarah! Baruch invites you to Shabbat Friday, July 10 at 19:31. RSVP? Any dietary needs? Reply yes/no/restrictions
```

## Prep reminders (WhatsApp)

**Friday 12:00**
```
📋 *Shabbat Prep: countdown begins*

Your checklist:
⬜ Prep vegetables (60 min)
⬜ Start cooking main dish (120 min)
⬜ Set table (30 min)
⬜ Shower / get ready (30 min)
⬜ Set phone to Do Not Disturb (5 min)
⬜ Light candles

*Candles at 19:31.* You've got this! 🕯️
```

**T-120**
```
⚡ *Prep mode: 2 hours to candles*

Your checklist:
⬜ Set table (30 min)
⬜ Shower / get ready (30 min)
⬜ Set phone to Do Not Disturb (5 min)
⬜ Light candles

Turn off work notifications. Cook now. Candles at 19:31.
```

**T-5**
```
🕯️ *Candles in 5 minutes*

See you after Havdalah. Shabbat Shalom! ✨
```

## RSVP confirmations

- Confirmed: `Wonderful, Sarah! 🎉 See you Friday, July 10. Shabbat Shalom!`
- Declined: `No worries, Sarah — we'll miss you! Another week soon. 🙂`
- Maybe: `Thanks Sarah! Let us know by Thursday if you can. 🤞`

## Host RSVP summary (Thu evening)

```
📊 *RSVP summary*

✅ Confirmed: 2 — Sarah, David
❌ Declined: 0
⏳ No response: 1 — Rivka

🥗 Dietary: Vegetarian
```

## Inbound messages the parser understands

| Guest sends | Parsed as |
|---|---|
| `Yes! We're 2 and I'm vegetarian` | Confirmed, headcount 2, Vegetarian |
| `Sorry, can't make it this week` | Declined |
| `אולי, אעדכן ביום חמישי` | Maybe |
| `כן! אני צמחוני ואביא יין` | Confirmed, Vegetarian, bringing wine |
| `Coming, party of 4, I'll bring dessert` | Confirmed, headcount 4, bringing dessert |
