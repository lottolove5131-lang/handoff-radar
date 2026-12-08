# Privacy Policy — Handoff Radar for Jira & Confluence

**Effective Date:** December 8, 2026  
**Last Updated:** December 8, 2026

## 1. Overview & Runs on Atlassian Commitment

**Handoff Radar for Jira & Confluence** ("Handoff Radar", "the App") is built 100% on **Atlassian Forge** and qualifies for **Runs on Atlassian**.

- **Zero External Servers:** The App does not operate any external backend servers, remote databases, or third-party hosting infrastructure.
- **Zero External Egress:** The App makes **no outbound HTTP requests** to external domains. All API calls occur exclusively inside Atlassian's cloud infrastructure (Jira Cloud REST API, Confluence Cloud REST API, Atlassian Teamwork Graph API, and Forge Key-Value Storage).
- **Zero Third-Party AI Processors:** All Rovo Agent reasoning runs natively inside Atlassian Rovo. No customer data is ever sent to external LLM APIs.

## 2. Data Accessed by the App

All reads and writes execute strictly in the requesting user's Atlassian permission context (`asUser()`):

| Data Category | Purpose | Storage |
|---|---|---|
| Jira issue metadata (keys, summaries, priorities, statuses, due dates, assignees, reporters, commenters, labels) | Compute Bus Factor Risk Scores (0–100) and recommend backup owners | Processed in-memory during request; not copied externally |
| Confluence page titles, space keys, version authors, and update timestamps | Detect sole-author SOPs (Bus Factor = 1) and publish user-confirmed Handoff Runbooks | Processed in-memory; published runbooks live in your own Confluence space |
| Atlassian Teamwork Graph user-asset relationships (when enabled on your site) | Improve backup owner co-contributor overlap recommendations | Processed in-memory during request |
| App configuration & audit records (project-to-space mapping, confirmed backup owner names, co-owner review requests, runbook audit timestamps) | Persist handoff governance audit trail inside your Atlassian tenant | Stored exclusively in **Atlassian Forge Storage (`@forge/kvs`)** |

## 3. Data Retention & Deletion

- All persisted governance records reside inside your Atlassian tenant's isolated Forge Storage partition.
- Uninstalling Handoff Radar from your Jira/Confluence site stops all data access immediately, and Atlassian Forge automatically manages storage lifecycle and deletion in accordance with Atlassian Cloud retention policies.
- Administrators may request removal of stored audit keys at any time via the support channel listed on the Atlassian Marketplace listing.

## 4. Data Sharing & Sale

We **never** sell, rent, share, or disclose customer data to third parties. Because Handoff Radar operates with zero external egress, the developer never receives or views your Jira issues, Confluence pages, or user directories.

## 5. Security & Permissions

Handoff Radar requests only the minimum Forge scopes needed to analyze Jira/Confluence ownership and publish confirmed Handoff Runbooks:
- `read:jira-work`, `write:jira-work`, `read:jira-user`
- `read:page:confluence`, `write:page:confluence`, `read:space:confluence`, `read:confluence-content.summary`
- `read:graph:user:atlassian`, `read:graph:issue:jira`, `read:graph:page:confluence`
- `storage:app`

All write actions (publishing a Confluence Handoff Runbook or assigning a Jira backup label/comment) require explicit user action or human confirmation.

## 6. Contact

For privacy or security questions regarding Handoff Radar, contact the app maintainer via the Support URL on the Atlassian Marketplace listing.
