import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeBusFactorReport,
  analyzePageConcentration,
  analyzeIssueRisk,
  findOwnerInReport,
  buildHandoffRunbook,
  classifyRiskTier,
  escapeHtml,
} from '../src/radar.js';
import { createNorthstarDemoDataset, DEMO_REFERENCE_NOW, DEMO_USERS } from '../src/demoFixtures.js';

describe('Handoff Radar — Pure Bus Factor Core Engine (Business Teams)', () => {
  it('ranks Finance Month-End sole owner (Alex Rivera) as CRITICAL and excludes Done tickets', () => {
    const dataset = createNorthstarDemoDataset('NOPS', 'NORTHOPS');
    const report = computeBusFactorReport({
      ...dataset,
      sourceInfo: { mode: 'teamwork-graph', teamworkGraphAvailable: true, isDemoData: false },
    });

    assert.equal(report.projectKey, 'NOPS');
    assert.equal(report.spaceKey, 'NORTHOPS');
    assert.equal(report.sourceInfo.teamworkGraphAvailable, true);
    assert.equal(report.sourceInfo.teamworkGraphEdges, 4);

    // 15 fixtures total, 1 is Done (NOPS-115) => 14 open issues
    assert.equal(report.summary.totalOpenIssues, 14);
    assert.equal(report.summary.unassignedStaleBlockerCount, 1);
    assert.equal(report.unassignedStaleBlockers[0].key, 'NOPS-114');

    const alex = findOwnerInReport(report, 'Alex Rivera');
    assert.ok(alex, 'Alex Rivera must be present in report');
    assert.equal(alex.department, 'Finance');
    assert.equal(alex.openIssueCount, 5); // NOPS-115 Done is excluded!
    assert.equal(alex.highPriorityCount, 5);
    assert.equal(alex.soleOwnerSopCount, 2); // 90001 (100%) and 90002 (92% >= 85%)
    assert.ok(alex.riskScore >= 75, `Expected Alex riskScore >= 75, got ${alex.riskScore}`);
    assert.equal(alex.riskTier.code, 'CRITICAL');
    assert.equal(alex.busFactorOne, true);

    // Highest risk owner must be sorted first
    assert.equal(report.owners[0].accountId, DEMO_USERS.alex.accountId);
  });

  it('recommends the highest-overlap non-overloaded backup owners across Finance, HR, and Legal', () => {
    const dataset = createNorthstarDemoDataset('NOPS', 'NORTHOPS');
    const report = computeBusFactorReport(dataset);

    const alex = findOwnerInReport(report, 'Alex Rivera');
    assert.equal(alex.recommendedBackup.displayName, 'Priya Nair');
    assert.ok(alex.recommendedBackup.overlapScore >= 60, `Expected Priya overlap >= 60, got ${alex.recommendedBackup.overlapScore}`);
    assert.equal(alex.recommendedBackup.capacityStatus, 'Available');

    const mina = findOwnerInReport(report, 'Mina Park');
    assert.equal(mina.department, 'HR');
    assert.equal(mina.soleOwnerSopCount, 1);
    assert.equal(mina.recommendedBackup.displayName, 'Taylor Brooks');
    assert.ok(mina.recommendedBackup.overlapScore >= 50);

    const devon = findOwnerInReport(report, 'Devon Cole');
    assert.equal(devon.department, 'Legal');
    assert.equal(devon.soleOwnerSopCount, 1);
    assert.ok(devon.recommendedBackup, 'Devon must receive a backup candidate');
  });

  it('detects sole-owner SOPs (>=85% single-author share) vs co-maintained playbooks', () => {
    const dataset = createNorthstarDemoDataset('NOPS', 'NORTHOPS');

    // Page 90002: Alex 11 edits, Priya 1 edit (92% share => Bus Factor = 1)
    const treasuryPage = dataset.pages.find((p) => p.id === '90002');
    const treasuryAnalysis = analyzePageConcentration(
      treasuryPage,
      dataset.issues,
      dataset.graphSignals,
      DEMO_REFERENCE_NOW
    );
    assert.equal(treasuryAnalysis.isSoleOwner, true);
    assert.equal(treasuryAnalysis.busFactor, 1);
    assert.equal(treasuryAnalysis.primarySharePct, 92);
    assert.equal(treasuryAnalysis.recommendedCoMaintainers[0].displayName, 'Priya Nair');

    // Page 90006: Jordan 6, Taylor 5, Priya 4 => healthy multi-owner playbook
    const supportPage = dataset.pages.find((p) => p.id === '90006');
    const supportAnalysis = analyzePageConcentration(
      supportPage,
      dataset.issues,
      dataset.graphSignals,
      DEMO_REFERENCE_NOW
    );
    assert.equal(supportAnalysis.isSoleOwner, false);
    assert.equal(supportAnalysis.busFactor, 3);
    assert.ok(supportAnalysis.riskScore < treasuryAnalysis.riskScore);
  });

  it('computes contextual issue-panel warnings for both CRITICAL assigned and unassigned blocker issues', () => {
    const dataset = createNorthstarDemoDataset('NOPS', 'NORTHOPS');
    const report = computeBusFactorReport(dataset);

    const assignedRisk = analyzeIssueRisk('NOPS-101', report, null);
    assert.equal(assignedRisk.isUnassigned, false);
    assert.equal(assignedRisk.riskTier.code, 'CRITICAL');
    assert.equal(assignedRisk.recommendedBackup.displayName, 'Priya Nair');
    assert.ok(assignedRisk.warnings.length >= 2);

    const unassignedRisk = analyzeIssueRisk('NOPS-114', report, null);
    assert.equal(unassignedRisk.isUnassigned, true);
    assert.ok(unassignedRisk.riskScore >= 50);
    assert.ok(unassignedRisk.warnings[0].includes('unassigned'));
  });

  it('generates Confluence Storage HTML, valid ADF JSON, and Markdown preview with Top 5 checklist & XSS escaping', () => {
    const dataset = createNorthstarDemoDataset('NOPS', 'NORTHOPS');
    // Inject HTML special characters in summary to verify strict escaping
    dataset.issues[0].summary = 'Q4 Close & <script>alert("xss")</script> Payroll Accrual';
    const report = computeBusFactorReport(dataset);
    const alex = findOwnerInReport(report, 'Alex Rivera');

    const runbook = buildHandoffRunbook({
      owner: alex,
      report,
      reason: 'Year-End Leave & Holiday Coverage',
      requestedBy: 'Operations Director',
      now: DEMO_REFERENCE_NOW,
      spaceKey: 'NORTHOPS',
    });

    assert.equal(runbook.title, 'Handoff Runbook: Alex Rivera (NOPS) — 2026-12-08');
    assert.equal(runbook.checklist.length, 5);
    assert.equal(runbook.recommendedBackup.displayName, 'Priya Nair');

    // Storage HTML checks
    assert.ok(runbook.storageHtml.includes('<ac:structured-macro ac:name="info">'));
    assert.ok(runbook.storageHtml.includes('<ac:task-list>'));
    assert.ok(runbook.storageHtml.includes('Audit Trail &amp; Governance'));
    assert.ok(!runbook.storageHtml.includes('<script>'), 'Raw script tag must be HTML-escaped');
    assert.ok(runbook.storageHtml.includes('&lt;script&gt;'));

    // ADF JSON checks
    assert.equal(runbook.adfDocument.type, 'doc');
    assert.equal(runbook.adfDocument.version, 1);
    assert.ok(Array.isArray(runbook.adfDocument.content));

    // Markdown Preview checks
    assert.ok(runbook.markdownPreview.includes('Top 5 Transition Checklist'));
    assert.ok(runbook.markdownPreview.includes('Priya Nair'));
    assert.ok(runbook.markdownPreview.includes('Confirm to publish to Confluence space `NORTHOPS`'));
  });

  it('handles empty projects and single-person silos cleanly without crashing', () => {
    const emptyReport = computeBusFactorReport({
      projectKey: 'EMPTY',
      spaceKey: 'EMPTY',
      issues: [],
      pages: [],
      now: DEMO_REFERENCE_NOW,
    });
    assert.equal(emptyReport.summary.totalOpenIssues, 0);
    assert.equal(emptyReport.owners.length, 0);
    assert.equal(emptyReport.summary.overallHealth.code, 'HEALTHY');

    const soloReport = computeBusFactorReport({
      projectKey: 'SOLO',
      spaceKey: 'SOLO',
      issues: [
        {
          key: 'SOLO-1',
          summary: 'Payroll bank file submission',
          priority: 'Highest',
          status: 'In Progress',
          dueDate: '2026-12-10',
          updatedAt: '2026-11-10T00:00:00.000Z',
          assignee: { accountId: 'solo-1', displayName: 'Casey Morgan' },
          labels: ['finance', 'payroll'],
        },
      ],
      pages: [
        {
          id: '101',
          title: 'SOP: Payroll Bank Submission',
          spaceKey: 'SOLO',
          updatedAt: '2026-08-01T00:00:00.000Z',
          contributors: [{ accountId: 'solo-1', displayName: 'Casey Morgan', edits: 5 }],
        },
      ],
      now: DEMO_REFERENCE_NOW,
    });

    const soloOwner = soloReport.owners[0];
    assert.equal(soloOwner.breakdown.backupGap, 10);
    assert.equal(soloOwner.recommendedBackup, null);

    const runbook = buildHandoffRunbook({ owner: soloOwner, report: soloReport, now: DEMO_REFERENCE_NOW });
    assert.ok(runbook.recommendedBackup.displayName.includes('Select Backup Immediately'));
  });

  it('classifies risk tiers and escapes HTML helpers deterministically', () => {
    assert.equal(classifyRiskTier(80).code, 'CRITICAL');
    assert.equal(classifyRiskTier(60).code, 'HIGH');
    assert.equal(classifyRiskTier(30).code, 'MODERATE');
    assert.equal(classifyRiskTier(10).code, 'HEALTHY');
    assert.equal(escapeHtml(`A & "B" <C> 'D'`), 'A &amp; &quot;B&quot; &lt;C&gt; &#39;D&#39;');
  });
});
