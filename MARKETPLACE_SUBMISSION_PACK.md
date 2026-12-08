# Atlassian Marketplace Submission Pack — Handoff Radar for Jira & Confluence

> **Pricing & Compliance Check:** **100% FREE ($0 / 0 KRW)**. Do **NOT** enable "Paid via Atlassian", paid tiers, or Standard/Premium trials. List strictly as a **Free** Forge app eligible for the **Runs on Atlassian** badge!

---

## 1. Marketplace Listing Metadata

- **App Name:** `Handoff Radar for Jira & Confluence`
- **Tagline (<= 140 chars):** `Detect Single-Owner Knowledge Silos (Bus Factor = 1) and publish 1-click Confluence Handoff Runbooks before leave or offboarding.`
- **Pricing Model:** `Free`
- **Hosting / Deployment:** `Cloud (Atlassian Forge — Runs on Atlassian)`
- **Compatible Products:** `Jira` + `Confluence` (Cross-product Forge app with Rovo Agent & Teamwork Graph)
- **Primary Categories:**
  - `Project Management`
  - `ITSM & Operations`
  - `Admin Tools / Governance` (or `HR & Business Teams` / `Workflow`)
- **Keywords / Tags:** `bus factor`, `handoff`, `continuity`, `knowledge silo`, `business teams`, `HR`, `Finance`, `Legal`, `Operations`, `runbook`, `SOP`, `Rovo`, `Teamwork Graph`, `Runs on Atlassian`

---

## 2. Short Summary (Marketplace Overview)

Business teams — HR, Finance, Legal, Operations, and Customer Support — run mission-critical workflows in Jira and Confluence without Git pull requests or automated redundancy checks. When a key owner takes annual leave, parental leave, or transitions roles, **Single-Owner Knowledge Silos (Bus Factor = 1)** silently stall payroll cutoffs, month-end close, new-hire onboarding, and enterprise contract reviews.

**Handoff Radar** scans your Jira projects, Confluence SOP revision histories, and Atlassian Teamwork Graph collaboration signals to score per-person Bus Factor Risk (`0–100`), recommend the highest-overlap backup owner with available capacity, and publish a structured **Confluence Handoff Runbook** in one click — all **100% Runs on Atlassian** with zero external servers or third-party data transfer.

---

## 3. Three Core Highlights (Marketplace Highlight Cards)

### Highlight 1: Bus Factor Risk Heatmap for Business Teams
See every team member's transparent `0–100` Bus Factor Risk Score in a dedicated Jira Project Page (`Handoff Radar`). Filter by risk tier (`CRITICAL`, `HIGH`, `MODERATE`, `HEALTHY`) or business function (`Finance`, `HR`, `Legal`, `Support`, `Ops`), spot unassigned stale blockers, and catch Bus Factor = 1 bottlenecks weeks before holiday freezes or leave dates.

### Highlight 2: 1-Click Confluence Handoff Runbooks & Rovo Agent
Preview and publish a complete Confluence Handoff Runbook (Critical In-Flight Work, Sole-Owner SOPs, Recommended Primary/Secondary Backup Owners, Top 5 Tailored Transition Checklist Items, and Audit Trail) right from Jira — or ask **Handoff Radar Analyst** in Atlassian Rovo (*"Draft a handoff plan for Alex Rivera before vacation"*). Built-in human confirmation prevents accidental edits.

### Highlight 3: 100% Runs on Atlassian — Zero External Egress
Built natively on Atlassian Forge (`nodejs24.x`, UI Kit, `@forge/kvs`, Teamwork Graph + user-scoped Jira/Confluence APIs). Zero external servers, zero external LLM keys, and zero customer data leaves your Atlassian Cloud site.

---

## 4. Marketplace Review Ticket Notes (For Atlassian App Review Team)

Copy-paste into the Marketplace review submission notes:

> **Test Instructions for Atlassian Marketplace Reviewers:**
> 1. Install **Handoff Radar for Jira & Confluence** on a Jira + Confluence Cloud site (works on Free and Standard/Premium plans).
> 2. Open any Jira project → click **Handoff Radar** in the left project navigation sidebar.
>    - If the project already has issues, Handoff Radar scans live Jira work items + Confluence SOP version histories + Atlassian Teamwork Graph signals (with automatic graceful fallback to user-scoped REST APIs when Teamwork Graph beta scopes are unavailable on the test tenant).
>    - If testing on an empty fresh site, Handoff Radar automatically offers a clearly labeled **"Preview Sample Business Team (Northstar Ops)"** toggle showing realistic Finance, HR, Legal, and Support fixtures.
> 3. Click **Generate Handoff Runbook** next to any owner → review the human-in-the-loop Top 5 Transition Checklist preview → click **Confirm & Publish to Confluence** to create a live Confluence Storage Format runbook page and verify the Forge KVS audit log entry.
> 4. Open any Jira issue → expand the **Bus Factor & Handoff** issue panel to inspect single-owner warnings and test 1-click **Assign Backup Owner** (adds `handoff-backup-assigned` label + ADF comment + Forge KVS record).
> 5. Open any Confluence page → click the **Owner Concentration** content byline item to inspect sole-author percentage and test **Request Co-Owner Review**.
> 6. (On Rovo-enabled sites) Open **Handoff Radar Analyst** in Rovo and ask: *"Who has the highest bus factor risk in this project?"* or *"Draft a handoff plan for Alex Rivera."*
>
> **Security & Runs on Atlassian Verification:**
> - Zero `permissions.external` entries in `manifest.yml` — zero external egress.
> - All API calls execute via `api.asUser()` respecting customer permissions.
> - Privacy Policy (`PRIVACY.md`) and Terms of Use (`TERMS.md`) are included in the public repository.

---

## 5. Required Visual Assets Checklist (Before Clicking Submit)

- [ ] App Icon (`144x144` PNG, clean radar/shield emblem, transparent or solid Atlassian-friendly blue/teal background)
- [ ] Screenshot 1 (`1840x900`): Jira Project Page — **Bus Factor Risk Heatmap** showing CRITICAL/HIGH/HEALTHY lozenges, KPI cards, and Northstar Ops Finance/HR/Legal/Support rows
- [ ] Screenshot 2 (`1840x900`): **Human-in-the-Loop Runbook Preview + Published Confluence Handoff Runbook** with Atlassian Status macro and Top 5 `<ac:task-list>` checklist
- [ ] Screenshot 3 (`1840x900`): **Jira Issue Panel (`Bus Factor & Handoff`)** + **Confluence Byline (`Owner Concentration`)** + **Rovo Agent (`Handoff Radar Analyst`)**
- [ ] Public GitHub URLs for `PRIVACY.md`, `TERMS.md`, and `README.md` (Support / Docs URL)

---

## 6. Deployment & Publish Sequence (0 KRW Free Flow)

```powershell
# 1. Load Forge credentials (never echo token)
$auth = Get-Content "C:\Users\User\Documents\Playground\.auth\atlassian_forge_token.json" | ConvertFrom-Json
$env:FORGE_EMAIL = $auth.email
$env:FORGE_API_TOKEN = $auth.token

# 2. Register app & deploy to development + production
Set-Location "C:\Users\User\Desktop\공모전\_work\agy_1208\codegeist_handoff_radar"
forge register "Handoff Radar"
forge lint
forge deploy -e development
forge deploy -e production

# 3. Install on Free Developer Site (Jira + Confluence)
forge install --product jira --environment production
forge install --product confluence --environment production

# 4. Open Atlassian Developer Console -> Distribution -> Share -> Submit to Marketplace (FREE listing!)
```
