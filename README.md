# Handoff Radar for Jira & Confluence

**Detect Single-Owner Knowledge Silos (Bus Factor = 1) and generate 1-click Confluence Handoff Runbooks before vacations, parental leave, or offboarding.**

Built 100% on **Atlassian Forge** (**Runs on Atlassian** — zero external servers, zero external egress, zero third-party data transfer) for **Atlassian Codegeist 2026** (*Apps for Business Teams* · *Teamwork Graph* · *Best Marketplace Published App*).

---

## Why Business Teams Need Handoff Radar

Software engineering teams have Git, pull requests, and CI/CD to enforce code review and redundancy. **Business teams — HR, Finance, Legal, Operations, and Customer Support — do not.**

When a Senior Finance Lead goes on year-end leave during month-end close, or an HR Specialist takes parental leave mid-onboarding, critical institutional knowledge often sits with **one person** across Jira tickets and sole-authored Confluence SOPs (**Bus Factor = 1**).

**Handoff Radar** turns Jira, Confluence, and Atlassian Teamwork Graph into an always-on **Operational Continuity Radar**:

1. **Bus Factor Risk Heatmap (`jira:projectPage`)** — Scores every team member `0–100` across five transparent risk dimensions: ticket concentration, high-priority/due-soon workload, sole-owner Confluence SOPs, stale/blocked work, and backup coverage gap.
2. **Contextual Single-Owner Alerts (`jira:issuePanel`)** — Surfaces single-owner warnings directly on individual Jira tickets, recommends the highest-overlap backup teammate, and confirms backup coverage with 1 click (`handoff-backup-assigned` label + ADF comment + Forge KVS audit record).
3. **SOP Owner Concentration Badge (`confluence:contentBylineItem`)** — Flags Confluence SOPs/runbooks where one author owns >=85% of edits, surfaces staleness, and lets leads request a co-maintainer review.
4. **Handoff Radar Analyst (`rovo:agent` + `rovo:mcp` + 5 `action` tools)** — Ask Rovo *"Who has the highest bus factor risk before year-end?"* or *"Draft a handoff plan for Alex Rivera before vacation."* Enforces **human-in-the-loop confirmation** before publishing any Confluence page or mutating any Jira issue.
5. **1-Click Confluence Handoff Runbook Generator** — Publishes a clean Confluence Storage Format runbook containing:
   - Risk & Coverage Summary (with Atlassian Status macros)
   - Critical In-Flight Jira Work
   - Sole-Owner Operational SOPs (Bus Factor = 1)
   - Recommended Primary & Secondary Backup Owners (scored by co-contributor overlap & capacity headroom)
   - Top 5 Tailored Transition Checklist Items (`<ac:task-list>`)
   - Governance Audit Trail

---

## Architecture & Teamwork Graph Integration

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      100% Runs on Atlassian (Forge)                     │
│                                                                         │
│  UI Kit Surfaces                    Rovo AI & MCP                       │
│  ├─ jira:projectPage                ├─ rovo:agent (Handoff Radar        │
│  ├─ jira:issuePanel                 │   Analyst)                        │
│  └─ confluence:contentBylineItem    ├─ rovo:mcp (5 continuity tools)    │
│                                     └─ action (GET / CREATE / UPDATE)   │
│                          │                                              │
│                          ▼                                              │
│               src/service.js + src/radar.js (Pure Core Engine)          │
│                          │                                              │
│       ┌──────────────────┼──────────────────┐                           │
│       ▼                  ▼                  ▼                           │
│  Teamwork Graph     Jira REST v3 +     Forge KVS (@forge/kvs)           │
│  requestTeamwork    Confluence REST v2 Audit Trail, Backup Registry,    │
│  Graph() + Safe     (User-Scoped       SOP Co-Owner Requests            │
│  REST Fallback      Fallback)                                           │
└─────────────────────────────────────────────────────────────────────────┘
```

- **Teamwork Graph (`src/twg.js`)**: Queries `api.asUser().requestTeamworkGraph(...)` with curated GraphQL queries (`atlassianUser`, `assignedJiraWorkItems`, `contributedConfluencePages`) to compute cross-product collaboration edges. If a site does not yet have Teamwork Graph scopes activated, Handoff Radar degrades gracefully (`mode: "rest-fallback"`) using user-scoped Jira REST v3 and Confluence REST v2 APIs — never crashing.
- **Zero External Egress**: All computation happens inside Forge (`nodejs24.x`, `arm64`) and all state lives inside `@forge/kvs`.

---

## Bus Factor Risk Score Formula (0–100)

| Component | Max Points | What It Measures |
|---|---:|---|
| Ticket Concentration | 30 | Share of open project issues + raw open queue load |
| Critical Workload | 25 | High/Highest priority open issues + deadlines within 7 days |
| Sole-Owner SOPs | 25 | Confluence SOPs where owner holds 100% or >=85% of edits |
| Blocker & Staleness | 10 | Blocked/waiting tickets or items untouched for >=14 days |
| Backup Coverage Gap | 10 | Penalty when no teammate has >=70% co-contributor overlap |

Risk Tiers: **CRITICAL (`75–100`)** · **HIGH (`50–74`)** · **MODERATE (`25–49`)** · **HEALTHY (`0–24`)**

---

## Local Development & Verification

```bash
npm install
npm test          # Runs node --test across Finance, HR, Legal, Support, and TWG fallback suites
forge lint        # Validates Forge manifest.yml, modules, scopes, and handlers
```

### Deploy to a Free Atlassian Developer Site (0 KRW)

```bash
forge register    # Registers a new Forge App ID in manifest.yml
forge deploy -e development
forge install --product jira --site <your-site>.atlassian.net
forge install --product confluence --site <your-site>.atlassian.net
```

---

## Privacy, Security & Licensing

- **Pricing**: **100% Free** on Atlassian Marketplace.
- **Data Residency**: Runs on Atlassian — zero external servers, zero analytics trackers, zero third-party LLM keys.
- **Documentation**: See [PRIVACY.md](./PRIVACY.md) and [TERMS.md](./TERMS.md).
- **License**: MIT.
- *All sample personas and team fixtures ("Northstar Operations", "Alex Rivera", "Mina Park", "Devon Cole", "Priya Nair", "Jordan Kim", "Taylor Brooks") are 100% fictional.*
