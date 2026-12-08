/**
 * Handoff Radar Service Layer
 * Connects live Jira/Confluence/Teamwork Graph collectors, Forge KVS storage,
 * and the pure Bus Factor calculation engine in src/radar.js.
 */

import {
  computeBusFactorReport,
  analyzePageConcentration,
  analyzeIssueRisk,
  findOwnerInReport,
  buildHandoffRunbook,
} from './radar.js';
import { createNorthstarDemoDataset } from './demoFixtures.js';
import { fetchTeamworkGraphSignals } from './twg.js';
import {
  fetchProjectIssues,
  fetchSpacePages,
  fetchSingleConfluencePage,
  publishConfluenceRunbookPage,
  recordBackupOnJiraIssue,
} from './dataSource.js';
import {
  getProjectSpaceKey,
  saveProjectSpaceKey,
  getAuditLog,
  appendAuditEntry,
  getIssueBackupRecord,
  saveIssueBackupRecord,
  getSopReviewRecord,
  saveSopReviewRecord,
} from './storage.js';

function collectActiveUsers(issues, pages) {
  const map = new Map();
  const add = (u) => {
    if (!u || !u.accountId || map.has(u.accountId)) return;
    map.set(u.accountId, u);
  };
  for (const i of issues || []) {
    add(i.assignee);
    add(i.reporter);
  }
  for (const p of pages || []) {
    for (const c of p.contributors || []) add(c);
  }
  return [...map.values()];
}

export async function scanProject({ projectKey, spaceKey = '', useDemo = false }) {
  const cleanProjectKey = String(projectKey || 'OPS').trim().toUpperCase();
  const savedSpace = spaceKey ? String(spaceKey).trim() : await getProjectSpaceKey(cleanProjectKey);
  if (spaceKey && String(spaceKey).trim()) {
    await saveProjectSpaceKey(cleanProjectKey, String(spaceKey).trim());
  }

  const auditLog = await getAuditLog(cleanProjectKey);

  if (useDemo) {
    const demo = createNorthstarDemoDataset(cleanProjectKey, savedSpace || 'NORTHOPS');
    const report = computeBusFactorReport({
      ...demo,
      sourceInfo: {
        mode: 'sample-business-team',
        teamworkGraphAvailable: true,
        isDemoData: true,
        fallbackReason: null,
      },
    });
    return { report, spaces: [], auditLog };
  }

  let issues = [];
  let liveError = null;
  try {
    issues = await fetchProjectIssues(cleanProjectKey);
  } catch (err) {
    liveError = String(err && err.message ? err.message : err);
  }

  const { space, pages, spaces } = await fetchSpacePages(savedSpace);
  const resolvedSpaceKey = (space && space.key) || savedSpace || '';

  // Auto-surface realistic sample data only when the live project has 0 issues AND 0 pages
  if (issues.length === 0 && pages.length === 0) {
    const demo = createNorthstarDemoDataset(cleanProjectKey, resolvedSpaceKey || 'NORTHOPS');
    const report = computeBusFactorReport({
      ...demo,
      sourceInfo: {
        mode: 'sample-empty-site',
        teamworkGraphAvailable: true,
        isDemoData: true,
        fallbackReason: liveError || 'No live issues found in this project yet — displaying Northstar Operations sample team.',
      },
    });
    return { report, spaces, auditLog };
  }

  const activeUsers = collectActiveUsers(issues, pages);
  const twg = await fetchTeamworkGraphSignals(activeUsers);

  const report = computeBusFactorReport({
    projectKey: cleanProjectKey,
    spaceKey: resolvedSpaceKey,
    issues,
    pages,
    graphSignals: twg,
    sourceInfo: {
      mode: twg.mode,
      teamworkGraphAvailable: twg.available,
      isDemoData: false,
      fallbackReason: twg.fallbackReason,
    },
  });

  return { report, spaces, auditLog };
}

export async function inspectOwner({ projectKey, ownerQuery, spaceKey = '', useDemo = false }) {
  const { report } = await scanProject({ projectKey, spaceKey, useDemo });
  const owner = findOwnerInReport(report, ownerQuery);
  if (!owner) {
    return {
      found: false,
      projectKey: report.projectKey,
      message: `No owner matching "${ownerQuery}" found in project ${report.projectKey}.`,
      availableOwners: report.owners.map((o) => ({ displayName: o.displayName, riskScore: o.riskScore })),
    };
  }
  return {
    found: true,
    projectKey: report.projectKey,
    spaceKey: report.spaceKey,
    sourceInfo: report.sourceInfo,
    owner,
  };
}

export async function draftRunbook({
  projectKey,
  ownerQuery,
  spaceKey = '',
  reason = 'Planned Leave / Continuity Coverage',
  requestedBy = 'Team Lead',
  useDemo = false,
}) {
  const { report } = await scanProject({ projectKey, spaceKey, useDemo });
  const owner = findOwnerInReport(report, ownerQuery);
  if (!owner) {
    throw new Error(`No owner matching "${ownerQuery}" found in project ${report.projectKey}.`);
  }

  const runbook = buildHandoffRunbook({
    owner,
    report,
    reason,
    requestedBy,
    spaceKey: spaceKey || report.spaceKey,
  });

  return {
    confirmed: false,
    requiresHumanConfirmation: true,
    nextStep: 'Review the draft below and explicitly confirm before publishing to Confluence.',
    runbook,
  };
}

export async function publishRunbook({
  projectKey,
  ownerQuery,
  spaceKey = '',
  backupOwnerQuery = '',
  reason = 'Planned Leave / Continuity Coverage',
  requestedBy = 'Team Lead',
  useDemo = false,
}) {
  const { report } = await scanProject({ projectKey, spaceKey, useDemo });
  const owner = findOwnerInReport(report, ownerQuery);
  if (!owner) {
    throw new Error(`No owner matching "${ownerQuery}" found in project ${report.projectKey}.`);
  }

  const backupOverride = backupOwnerQuery
    ? {
        displayName: String(backupOwnerQuery).trim(),
        overlapScore:
          owner.backupCandidates.find(
            (c) => c.displayName.toLowerCase() === String(backupOwnerQuery).trim().toLowerCase()
          )?.overlapScore ?? 100,
        capacityStatus: 'Confirmed',
        reasons: ['Confirmed by team lead during handoff creation'],
      }
    : null;

  const runbook = buildHandoffRunbook({
    owner,
    report,
    backupOverride,
    reason,
    requestedBy,
    spaceKey: spaceKey || report.spaceKey,
  });

  const published = await publishConfluenceRunbookPage({
    spaceKey: runbook.spaceKey,
    title: runbook.title,
    storageHtml: runbook.storageHtml,
  });

  const auditEntry = await appendAuditEntry({
    action: 'HANDOFF_RUNBOOK_PUBLISHED',
    projectKey: report.projectKey,
    spaceKey: published.spaceKey,
    ownerDisplayName: owner.displayName,
    backupDisplayName: runbook.recommendedBackup.displayName,
    riskScore: owner.riskScore,
    pageId: published.pageId,
    pageTitle: published.title,
    pageUrl: published.url,
    requestedBy,
    reason,
  });

  return {
    published,
    runbook: {
      title: runbook.title,
      ownerDisplayName: runbook.ownerDisplayName,
      riskScore: runbook.riskScore,
      recommendedBackup: runbook.recommendedBackup,
      checklist: runbook.checklist,
    },
    auditEntry,
  };
}

export async function getIssuePanelData({ issueKey, projectKey }) {
  const derivedProject = projectKey || String(issueKey || '').split('-')[0] || 'OPS';
  const [{ report }, backupRecord] = await Promise.all([
    scanProject({ projectKey: derivedProject }),
    getIssueBackupRecord(issueKey),
  ]);
  return analyzeIssueRisk(issueKey, report, backupRecord);
}

export async function assignIssueBackup({ issueKey, backupOwnerName, note = '', actor = 'Team Lead' }) {
  const cleanKey = String(issueKey || '').trim().toUpperCase();
  const cleanBackup = String(backupOwnerName || '').trim();
  if (!cleanKey || !cleanBackup) {
    throw new Error('Both issueKey and backupOwnerName are required.');
  }

  let jiraResult = null;
  let jiraError = null;
  try {
    jiraResult = await recordBackupOnJiraIssue({
      issueKey: cleanKey,
      backupOwnerName: cleanBackup,
      note,
      actor,
    });
  } catch (err) {
    jiraError = String(err && err.message ? err.message : err);
  }

  const record = await saveIssueBackupRecord(cleanKey, {
    backupOwnerName: cleanBackup,
    note,
    assignedBy: actor,
    syncedToJira: Boolean(jiraResult),
  });

  const projectKey = cleanKey.split('-')[0] || 'OPS';
  await appendAuditEntry({
    action: 'BACKUP_OWNER_ASSIGNED',
    projectKey,
    issueKey: cleanKey,
    backupDisplayName: cleanBackup,
    requestedBy: actor,
    reason: note || 'Single-owner issue coverage',
  });

  return {
    record,
    jiraResult,
    jiraWarning: jiraError,
  };
}

export async function getBylineData({ pageId }) {
  const [page, reviewRecord] = await Promise.all([
    fetchSingleConfluencePage(pageId),
    getSopReviewRecord(pageId),
  ]);
  const twg = await fetchTeamworkGraphSignals(page.contributors || []);
  const analysis = analyzePageConcentration(page, [], twg);
  return {
    analysis,
    reviewRecord,
    sourceInfo: {
      mode: twg.mode,
      teamworkGraphAvailable: twg.available,
    },
  };
}

export async function requestSopCoOwnerReview({ pageId, coMaintainerName, actor = 'Page Viewer' }) {
  const cleanName = String(coMaintainerName || '').trim();
  if (!cleanName) {
    throw new Error('Please specify a co-maintainer name.');
  }
  const record = await saveSopReviewRecord(pageId, {
    coMaintainerName: cleanName,
    requestedBy: actor,
    status: 'REQUESTED',
  });
  await appendAuditEntry({
    action: 'SOP_CO_OWNER_REQUESTED',
    projectKey: 'CONFLUENCE',
    pageId: String(pageId),
    backupDisplayName: cleanName,
    requestedBy: actor,
    reason: 'Reduce SOP Bus Factor = 1 risk',
  });
  return record;
}
