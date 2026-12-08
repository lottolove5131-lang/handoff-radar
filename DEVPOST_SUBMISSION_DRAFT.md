# Devpost Submission Draft — Atlassian Codegeist 2026

- **Project Name:** `Handoff Radar for Jira & Confluence`
- **Tagline:** `Eliminate Bus Factor = 1 silos for HR, Finance, Legal & Ops teams with Teamwork Graph scoring and 1-click Confluence Handoff Runbooks.`
- **Target Tracks & Bonus Prizes:**
  - **Primary Category:** Apps for Business Teams
  - **Bonus Prizes:** Teamwork Graph · Best Marketplace Published App (Runs on Atlassian)
- **Public GitHub Repository:** `https://github.com/lottolove5131-lang/handoff-radar`
- **Public YouTube Demo Video (`한 자리 필름`, 2:01 narrated):** `https://youtu.be/vRFNPmBoJ8A`
- **Public Forge Install Link:** `Desktop/공모전/_work/agy_1208/codegeist_handoff_radar/INSTALL_LINK.txt` (Production v2.0.0, `Runs on Atlassian` eligible)
- **Built With:** `atlassian-forge`, `jira`, `confluence`, `rovo`, `teamwork-graph`, `forge-ui-kit`, `forge-kvs`, `nodejs`, `react`

---

## Inspiration (Potential Impact & Story)

Every December — and before every parental leave, sabbatical, or role change — business teams hit the same invisible wall: **Single-Owner Knowledge Silos (Bus Factor = 1)**.

Engineering teams protect themselves with Git blame, mandatory code reviews, and CI pipelines. **HR, Finance, Legal, Operations, and Customer Support teams do not.** Their mission-critical processes live across Jira tickets and sole-authored Confluence SOPs:
- Who else knows how to run the multi-currency payroll bank token cutoff when the Senior Finance Lead goes on leave?
- Which January new-hire onboarding tasks and benefits carrier sync SOPs have only ever been edited by one HR specialist?
- Which enterprise MSA/DPA redline approvals are blocked or unassigned ahead of a holiday freeze?

We built **Handoff Radar** so any business team lead can spot Bus Factor = 1 risks in seconds and generate a complete, human-verified **Confluence Handoff Runbook** in one click — without ever leaving Jira or Confluence.

---

## What It Does (Design & User Experience)

Handoff Radar embeds operational continuity natively across **four Atlassian surfaces**:

1. **Jira Project Page — Bus Factor Risk Heatmap (`Handoff Radar`)**
   - Displays Project Bus Factor Health, Critical Owners (`>=75`), Sole-Owner SOPs, and Unassigned Stale Blockers at a glance.
   - Filters by Risk Tier (`CRITICAL`, `HIGH`, `MODERATE`, `HEALTHY`) and Business Function (`Finance`, `HR`, `Legal`, `Support`, `Ops`).
   - Shows a ranked **Recommended Backup Owner** for every person — scored by real co-contributor overlap AND capacity headroom (never recommending someone who is already overloaded!).
   - **1-Click "Generate Handoff Runbook"** opens a human-in-the-loop preview with the Top 5 tailored transition checklist items before publishing directly to Confluence and writing an immutable audit log to Forge Storage.
2. **Jira Issue Panel (`Bus Factor & Handoff`)**
   - Warns right inside an individual ticket when its assignee holds a high Bus Factor score or sole-authored SOPs, and lets leads confirm a backup owner in one click (adds `handoff-backup-assigned` label + structured ADF comment + Forge KVS record).
3. **Confluence Content Byline (`Owner Concentration`)**
   - Flags operational SOPs and runbooks where a single author holds `100%` or `>=85%` of page revisions, shows contributor share breakdown and staleness, and lets teams trigger a **Co-Owner Review Request**.
4. **Rovo Agent & Rovo MCP (`Handoff Radar Analyst`)**
   - Exposes 5 structured actions (`scan-project-risk`, `inspect-owner-risk`, `draft-handoff-plan`, `create-handoff-runbook`, `assign-backup-owner`).
   - Team leads can ask *"Who has the highest bus factor risk before year-end?"* or *"Draft a handoff plan for Alex Rivera before vacation."*
   - Strict **Human-in-the-Loop Safety**: The agent always calls `draft-handoff-plan` first and requires explicit confirmation before creating a Confluence page or modifying a Jira issue.

---

## How We Built It (Technical Implementation & Innovation)

- **100% Runs on Atlassian (Forge `nodejs24.x`, `arm64`, Native UI Kit, `@forge/kvs`)**:
  - **Zero external servers, zero external egress, zero third-party LLM APIs.** All customer data stays inside the customer's Atlassian Cloud site.
- **Pure, Auditable Risk Engine (`src/radar.js`)**:
  - Transparent 5-factor `0–100` Bus Factor Risk Score: Ticket Concentration (`0–30`), Critical/Due-Soon Workload (`0–25`), Sole-Owner Confluence SOPs (`0–25`), Blocker & Staleness (`0–10`), and Backup Coverage Gap (`0–10`).
  - Dual-format output generator producing valid **Confluence Storage Format XHTML** (with Atlassian `<ac:structured-macro ac:name="status">`, info panels, `<ac:task-list>`, and strict HTML/XSS escaping), **Atlassian Document Format (ADF JSON)**, and **Markdown preview** for Rovo chat.
- **Resilient Atlassian Teamwork Graph Integration (`src/twg.js`)**:
  - Executes curated GraphQL queries via `api.asUser().requestTeamworkGraph(...)` (`atlassianUser`, `assignedJiraWorkItems`, `contributedConfluencePages`) to synthesize weighted cross-product collaboration edges.
  - Implements **graceful, permission-safe fallback**: on tenants where Teamwork Graph beta scopes are not yet active (e.g., fresh Free Developer Sites), Handoff Radar never crashes — it transparently switches to user-scoped Jira REST v3 + Confluence REST v2 APIs (`mode: "rest-fallback"`) and clearly surfaces the active telemetry badge in UI Kit.
- **Deterministic Automated Verification (`node --test` + `forge lint`)**:
  - Comprehensive unit test suite covering realistic fictional **Northstar Operations** business team scenarios (Finance Month-End Close, HR Onboarding, Legal Contract Review, Customer Ops Escalations) plus Teamwork Graph happy-path and 403/exception fallback guarantees.

---

## Challenges We Ran Into

1. **Cross-Product Permission Safety & Teamwork Graph Variability**: Free developer sites and enterprise sites differ in Teamwork Graph scope activation. We solved this by building a strict non-throwing adapter in `src/twg.js` that bails fast on `401/403/404` and seamlessly combines Jira comment/reporter overlap with Confluence version-history co-editing so backup recommendations remain accurate on every site.
2. **Preventing Overloaded Backup Recommendations**: Early backup scoring recommended the most active teammate (who was *also* at Bus Factor = 1). We added a two-pass algorithm in `src/radar.js` that computes base workload first and factors **capacity headroom** into backup owner ranking.
3. **Human-Safe Rovo Automation**: Business teams should never worry about an AI agent silently publishing half-baked HR/Finance runbooks. Separating `draft-handoff-plan` (`GET`) from `create-handoff-runbook` (`CREATE`) and baking explicit confirmation gates into the Rovo prompt guarantees human control.

---

## Accomplishments That We're Proud Of

- **Zero-egress, 100% Runs on Atlassian architecture** across **Jira + Confluence + Rovo Agent + Rovo MCP + Teamwork Graph** in a single cohesive Forge manifest.
- **Explainable Bus Factor math** — every risk score shows its exact 5-component breakdown and why a specific backup owner was chosen.
- **Zero-friction onboarding for evaluators** — works out-of-the-box on live Jira/Confluence projects AND includes a clearly labeled sample Northstar Operations business team preview for brand-new empty test sites.

---

## What's Next for Handoff Radar

- Automated scheduled pre-holiday / quarterly Bus Factor digest reminders in Confluence via Forge Scheduled Triggers.
- Optional HR calendar / PTO status metadata integration via Atlassian Teamwork Graph external connectors (`graph:connector`) while preserving strict enterprise privacy controls.
- Organization-wide multi-project Executive Continuity Scorecard for COOs and VPs of Operations.

---

## 3-Minute Demo Video Script (For Judges)

- **0:00–0:30 (The Problem):** Show a real-world Finance/HR scenario — Alex Rivera holds 5 urgent Month-End Close tickets and 2 sole-authored Treasury/GL SOPs right before year-end leave.
- **0:30–1:15 (Jira Project Page Heatmap):** Open **Handoff Radar** in Jira. Walk through the KPI cards (Project Bus Factor = 1, Critical Owners, Sole-Owner SOPs, Unassigned Stale Blocker `NOPS-114`), filter by `Finance` / `HR` / `Legal`, and show Priya Nair recommended as Alex's backup with high overlap and Available capacity.
- **1:15–1:55 (1-Click Confluence Handoff Runbook):** Click **Generate Handoff Runbook**, inspect the human-in-the-loop Top 5 Transition Checklist preview, click **Confirm & Publish to Confluence**, and open the newly created Confluence Storage Format runbook with Status macros, tables, `<ac:task-list>`, and Audit Trail.
- **1:55–2:30 (Issue Panel + Confluence Byline):** Show the **Bus Factor & Handoff** panel on a Jira ticket (1-click **Assign Backup Owner**) and the **Owner Concentration** byline on a Confluence SOP (Bus Factor = 1 sole-author alert + **Request Co-Owner Review**).
- **2:30–3:00 (Rovo Agent + Runs on Atlassian Closing):** Ask **Handoff Radar Analyst** in Rovo: *"Who has the highest bus factor risk before year-end?"* → *"Draft a handoff plan for Alex Rivera."* Show human confirmation prompt and highlight **100% Free, 100% Runs on Atlassian, Zero External Egress**.
