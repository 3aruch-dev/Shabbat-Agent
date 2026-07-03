# 🗺️ Shabbat Agent – Development Roadmap

**Project Start**: July 4, 2026  
**Target Launch**: October 4, 2026 (12 weeks for full Phase 3)  
**Maintenance**: Ongoing (weekly updates, seasonal adjustments)

---

## 📋 Overview

The Shabbat Agent is delivered in **4 phases**:
- **Phase 1 (MVP)**: Core features, manual automation, basic workflows
- **Phase 2 (Automation)**: Scheduled triggers, fully autonomous agent
- **Phase 3 (Polish)**: Learning integration, refinement, edge cases
- **Phase 4 (Future)**: Nice-to-have enhancements

Each phase builds on the previous; early phases can be released independently.

---

## 🟡 Phase 1: MVP (Weeks 1–4)

**Goal**: Baruch can manually orchestrate Shabbat prep via WhatsApp/SMS; automation is partially automated.

### Deliverables
- ✅ Notion database infrastructure (Recipes, Meal Plans, Guests, Prep Tasks, RSVPs)
- ✅ Hebcal API integration (fetch Shabbat times weekly)
- ✅ Meal plan generation logic (suggest menus from recipe DB)
- ✅ Guest invitation workflow (send invites, track RSVPs via WhatsApp/SMS)
- ✅ Prep checklist generator (time-anchored tasks)
- ✅ Friday reminder system (12pm, 2h before, 30min before candle lighting)

### Key Features
| Feature | Status | Details |
|---------|--------|---------|
| Notion Databases | To Build | 12 databases: Recipes, Meal Plans, Guests, RSVPs, Invitations, Prep Tasks, Shabbat Times, Torah Portions, Ingredients, Away Status, Message Queue, Digests |
| Hebcal Integration | To Build | Fetch weekly Shabbat times + Torah portion name |
| Meal Plan UI | To Build | Notion interface: select # guests, dietary filters, suggest menus |
| WhatsApp Integration | To Build | Send invites, meal plan summaries, prep reminders via Twilio |
| SMS Integration | To Build | Fallback for guests without WhatsApp |
| Prep Checklist | To Build | Generate Friday tasks anchored to Shabbat time |
| Manual Reminders | To Build | Send Fri 12pm, 2h before, 30min before (manual trigger or simple cron) |
| Guest RSVP | To Build | Parse incoming WhatsApp/SMS responses, update Notion |

### GitHub Issues to Create
```
Phase 1: MVP

[ ] Setup: Notion database schema
[ ] Setup: Twilio account & phone numbers
[ ] Setup: GitHub Actions basic structure
[ ] API: Hebcal integration
[ ] API: Notion MCP connection
[ ] API: Twilio WhatsApp/SMS setup
[ ] Feature: Meal plan generation logic
[ ] Feature: Prep checklist generator
[ ] Feature: Guest invitation workflow
[ ] Feature: RSVP parsing
[ ] Feature: Friday reminder messages (WhatsApp/SMS)
[ ] Testing: Unit tests for core functions
[ ] Docs: SETUP.md, API integrations guide
```

### Success Criteria
- [ ] User can create meal plan via Notion (5 min)
- [ ] User can invite guests via WhatsApp/SMS
- [ ] User receives Friday reminders (3 messages)
- [ ] Guest responses update Notion RSVP table
- [ ] Meal plan summary sent to user before Friday

### Timeline
| Week | Tasks |
|------|-------|
| 1 | Notion setup, Twilio config, GitHub Actions skeleton |
| 2 | Hebcal + Notion MCP integration, meal plan logic |
| 3 | WhatsApp/SMS setup, reminder messages, RSVP parsing |
| 4 | Testing, debugging, documentation, Phase 1 release |

### Effort Estimate
- **Development**: 40-50 hours
- **Testing**: 10 hours
- **Documentation**: 5 hours
- **Total**: ~55-65 hours (~1 full-time week + part-time)

---

## 🟠 Phase 2: Automation (Weeks 5–8)

**Goal**: Agent runs autonomously on schedule. Baruch interacts only via WhatsApp/SMS; everything else is hands-free.

### Deliverables
- ✅ GitHub Actions cron jobs (4 scheduled triggers per week)
- ✅ Automated Gmail auto-responder (set before Shabbat, unset after)
- ✅ Automated Linear status blocking (mark Shabbat unavailable)
- ✅ Message Queue system (queue posts/emails for post-Shabbat sending)
- ✅ Digest generator (aggregate Email + Linear updates)
- ✅ Interactive RSVP buttons (WhatsApp Business API)

### Key Features
| Feature | Status | Details |
|---------|--------|---------|
| GitHub Actions Triggers | To Build | Cron: Tue 10am, Fri 12pm/2h before/30min before, Sat evening, Sun 9am |
| Meal Plan Auto-Prompt | To Build | Tue 10am: send "Plan this week's meal?" via WhatsApp |
| Prep Reminder Pipeline | To Build | Fri 12pm–30min before: escalating reminders |
| Gmail Auto-Away | To Build | Fri 2h before: set auto-responder. Sat evening: disable. |
| Linear Blocking | To Build | Fri 2h before: add "Shabbat" label, mute. Sat evening: unmute. |
| Message Queue | To Build | Notion table: queue emails/posts for after Havdalah |
| Queue Processor | To Build | Sat evening: send all queued items (staggered) |
| Digest Generator | To Build | Sun 8:30am: fetch Email + Linear, compile summary |
| Digest Sender | To Build | Sun 9am: send digest via WhatsApp |
| RSVP Buttons | To Build | Interactive WhatsApp buttons (Yes/No/Maybe) for guest responses |
| Two-Way Webhooks | To Build | Receive inbound WhatsApp/SMS, parse, update Notion |

### GitHub Issues to Create
```
Phase 2: Automation

[ ] GitHub Actions: meal-plan-trigger.yml (Tue 10am)
[ ] GitHub Actions: prep-reminders-trigger.yml (Fri schedule)
[ ] GitHub Actions: digital-shutdown-trigger.yml (Fri 2h before)
[ ] GitHub Actions: message-queue-trigger.yml (Sat evening)
[ ] GitHub Actions: digest-trigger.yml (Sun 9am)
[ ] Workflow: Meal plan auto-prompt
[ ] Workflow: Prep reminder escalation
[ ] Workflow: Gmail auto-responder automation
[ ] Workflow: Linear status blocking
[ ] Workflow: Message queue system
[ ] Workflow: Digest aggregation (Email + Linear)
[ ] API: Twilio webhook handler for inbound messages
[ ] Feature: Interactive RSVP buttons (WhatsApp)
[ ] Testing: Integration tests for all workflows
[ ] Testing: Dry-run mode for safe testing
[ ] Docs: SETUP.md (GitHub Actions config, secrets)
```

### Success Criteria
- [ ] All 5 cron jobs run on schedule (verified via GitHub Actions logs)
- [ ] Gmail auto-responder sets/unsets correctly (52 weeks)
- [ ] Linear status blocking works (52 weeks)
- [ ] Message queue sends items after Havdalah (0 losses)
- [ ] Digest generated and sent every Sunday
- [ ] Guest RSVP buttons work, responses parsed to Notion
- [ ] System runs fully autonomously (no manual intervention needed)

### Timeline
| Week | Tasks |
|------|-------|
| 5 | GitHub Actions setup, cron triggers, dry-run mode |
| 6 | Gmail + Linear automation, message queue system |
| 7 | Digest generator, RSVP button mechanics, webhook handler |
| 8 | Testing all workflows, edge case handling, Phase 2 release |

### Effort Estimate
- **Development**: 35-45 hours
- **Testing**: 15 hours
- **Debugging**: 10 hours
- **Total**: ~60-70 hours (~1.5 weeks)

---

## 🟢 Phase 3: Polish & Learning (Weeks 9–12)

**Goal**: System is production-ready, feature-complete, with learning component and analytics.

### Deliverables
- ✅ Torah Portion integration (Sefaria API, discussion prompts)
- ✅ Weekly parsha summary (Friday afternoon)
- ✅ Notion UI refinement (templates, views, filters)
- ✅ Error handling & retry logic (failed messages, timeouts)
- ✅ Analytics & reporting (what works, who comes, trends)
- ✅ Guest self-service (dietary form, auto-parsing)
- ✅ Comprehensive documentation
- ✅ Edge case handling (holidays, time zone changes, travel)

### Key Features
| Feature | Status | Details |
|---------|--------|---------|
| Sefaria API Integration | To Build | Fetch Torah text, commentaries |
| Parsha Summary Generation | To Build | Theme, key verses, discussion prompts |
| Parsha Message | To Build | Fri 2pm: send parsha summary via WhatsApp |
| Notion UI Templates | To Build | Guest list templates, meal plan views, analytics dashboard |
| Error Handling | To Build | Retry logic, fallback channels, error logging |
| Analytics | To Build | Track: meal plans used, guests attended, prompts engaged |
| Guest Forms | To Build | Dietary preferences form (link in WhatsApp invite) |
| Holiday Detection | To Build | Adjust Shabbat times for Erev Chag, Chol Hamoed |
| Timezone Handling | To Build | Handle daylight saving, location changes |
| Comprehensive Docs | To Build | API reference, troubleshooting, FAQ, examples |
| Testing Suite | To Build | Unit + integration tests, edge cases |
| Monitoring | To Build | Alert on failed workflows, message delivery failures |

### GitHub Issues to Create
```
Phase 3: Polish & Learning

[ ] API: Sefaria integration (Torah text + commentary)
[ ] Feature: Parsha summary generation
[ ] Feature: Weekly parsha message (Fri 2pm)
[ ] UI: Notion template database (recipes, guests, analytics)
[ ] UI: Dashboard views (who's coming, meals planned, trends)
[ ] Error Handling: Retry logic for failed messages
[ ] Error Handling: Fallback SMS when WhatsApp fails
[ ] Error Handling: Error logging & alerts
[ ] Testing: Comprehensive unit test suite
[ ] Testing: Integration tests for all workflows
[ ] Testing: Edge case tests (holidays, DST, travel)
[ ] Analytics: Track meal plans, guest attendance, engagement
[ ] Analytics: Generate weekly/monthly reports
[ ] Docs: Comprehensive API reference
[ ] Docs: Troubleshooting guide & FAQ
[ ] Docs: Architecture deep dive
[ ] Docs: Webhook handler documentation
[ ] Refactoring: Code cleanup, DRY principles
[ ] Performance: Optimize Notion queries
```

### Success Criteria
- [ ] Torah portion summary sent every Friday at 2pm
- [ ] All error cases handled gracefully (no silent failures)
- [ ] Analytics dashboard shows engagement metrics
- [ ] Guest form auto-parses dietary restrictions
- [ ] System handles holidays correctly (Erev Chag timing)
- [ ] Travel mode works (adjust Shabbat times for different location)
- [ ] Test coverage ≥ 80%
- [ ] All documentation complete and clear

### Timeline
| Week | Tasks |
|------|-------|
| 9 | Sefaria integration, parsha messages, Notion UI |
| 10 | Error handling, retry logic, analytics foundation |
| 11 | Guest forms, holiday detection, travel mode |
| 12 | Testing, documentation, polish, Phase 3 release |

### Effort Estimate
- **Development**: 40-50 hours
- **Testing**: 20 hours
- **Documentation**: 15 hours
- **Total**: ~75-85 hours (~2 weeks)

---

## 💜 Phase 4: Future Enhancements (Post-Launch)

**Goal**: Extended functionality for advanced use cases.

### Potential Features
- [ ] **Grocery Optimization**: Price ingredients across local grocers (Wolt, Zapp); auto-order
- [ ] **Budget Tracking**: Track who paid, who owes, split costs
- [ ] **Multi-Household**: Coordinate meals/guests across multiple homes
- [ ] **Travel Mode**: Auto-adjust Shabbat times when traveling (e.g., Cannes)
- [ ] **Gift Registry**: Track what guests bring, send thank-you messages
- [ ] **Video Greetings**: Record weekly parsha discussion for remote guests
- [ ] **Family Integration**: Invite family members, share meal planning
- [ ] **Nutrition Tracking**: Suggest recipes based on dietary goals
- [ ] **Social Analytics**: "Who came?" trends, favorite guest combos
- [ ] **Smart Home**: Integration with Shabbat lights, smart home automation

### Effort Estimate
- Varies by feature; budget 20-40 hours each

---

## 📊 Overall Timeline

```
Week 1-4   Phase 1: MVP (Core features, manual-ish)
Week 5-8   Phase 2: Automation (Fully autonomous)
Week 9-12  Phase 3: Polish (Learning, analytics, refinement)
Week 13+   Phase 4: Enhancements (Nice-to-have features)
```

**Total MVP-to-Launch**: 12 weeks (3 months)  
**With Phase 4**: Ongoing maintenance + quarterly feature releases

---

## 🎯 Critical Milestones

| Milestone | Week | Deliverable |
|-----------|------|-------------|
| Notion databases ready | 1 | All 12 tables created, relations set up |
| Meal planning works | 2 | User can plan meal, get shopping list |
| Guests can RSVP | 3 | WhatsApp/SMS invites, responses tracked |
| First fully autonomous Friday | 8 | Agent runs without manual intervention |
| Torah learning launched | 10 | Parsha summaries sent weekly |
| System stable for 4 weeks | 12 | Phase 3 release, ready for ongoing use |
| 52-week autonomous run | 52+ | Full year of successful automation |

---

## 🛠️ Development Workflow

### Per-Phase Release Cycle

1. **Planning** (Start of phase)
   - Review phase issues
   - Estimate effort
   - Assign tasks

2. **Development** (2-3 weeks)
   - Feature branches: `feature/add-*`
   - PR review required
   - CI tests must pass

3. **Testing** (1 week)
   - Unit + integration tests
   - Manual testing in dry-run mode
   - Edge case verification

4. **Documentation** (Parallel with dev)
   - API reference
   - Setup guides
   - Examples

5. **Release** (End of phase)
   - Create GitHub Release with changelog
   - Tag version (e.g., `v1.0.0` for Phase 1)
   - Deploy to production (GitHub Actions)

---

## 📈 Success Metrics (Full Year)

| Metric | Target | Measure |
|--------|--------|---------|
| **Uptime** | 99.9% | System runs all 52 weeks without manual intervention |
| **Meal Planning** | 52/52 weeks | Weekly menu generated on time |
| **Guest Coordination** | 100% RSVPs tracked | No dietary surprises, all guests accounted for |
| **Prep Completion** | 100% | All Friday tasks completed by candle lighting |
| **Digital Boundary** | 52/52 weeks | Away status set correctly, 0 work intrusions |
| **Post-Shabbat Digest** | 52/52 weeks | Sunday digest generated and sent |
| **Parsha Engagement** | ≥ 50% | Discussion prompts used at Shabbat table |
| **Time Saved** | 2-3 hrs/week | Reduced prep time vs. manual planning |

---

## 🗂️ GitHub Projects Setup

Create **GitHub Projects (v2)** board with columns:

```
📌 Backlog          All future issues and ideas
🔵 Phase 1 MVP      Weeks 1-4
🟠 Phase 2 Auto     Weeks 5-8
🟢 Phase 3 Polish   Weeks 9-12
🟣 Phase 4 Future   Post-launch enhancements
✅ Done             Completed features
```

**Labels** (for filtering):
- `phase-1`, `phase-2`, `phase-3`, `phase-4`
- `feature`, `bug`, `docs`, `chore`
- `high-priority`, `medium-priority`, `low-priority`
- `api`, `workflow`, `testing`, `ui`

---

## 🚀 Deployment Strategy

### Phase 1 & 2: Dry-Run Mode
- All messages logged, not sent
- Notion writes in sandbox tables
- Test extensively before live

### Phase 3+: Production Mode
- Live messages to real phone numbers
- Real Notion writes
- Monitoring & alerting enabled

### Rollback Plan
- Keep previous version tags in git
- GitHub Actions can revert to previous version
- Manual intervention if critical bug found

---

## 📝 Notes & Assumptions

- **Location**: Tel Aviv (Asia/Jerusalem timezone)
- **Shabbat Observance**: Full digital sabbatical (Fri evening to Sat evening)
- **Language**: Hebrew (Notion UI, parsha prompts) + English (code comments, docs)
- **Scalability**: Single-user (Baruch); Phase 4 can add multi-user support
- **Cost**: ~$5-10/month (Twilio), free (Notion, GitHub, Google APIs with limits)

---

## 📞 Questions & Decisions Needed

- [ ] **Phase 1 Release**: Ship with manual automation only, or add simple scheduled reminders?
- [ ] **Guest Self-Service**: Google Form vs. Notion form link vs. WhatsApp responses only?
- [ ] **Analytics**: Track detailed metrics (engagement, trends) or minimal tracking?
- [ ] **Travel Mode**: Support for Cannes trip (early July) or defer to Phase 4?
- [ ] **Locale**: Parsha prompts in Hebrew, English, or both?

---

**Roadmap Version**: 1.0  
**Last Updated**: July 4, 2026  
**Status**: Ready for Phase 1 kickoff
