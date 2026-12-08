/**
 * Handoff Radar — Forge Entry Point
 * Exports UI Kit Resolver handler + Rovo Agent / Rovo MCP Action handlers.
 */

import Resolver from '@forge/resolver';
import {
  scanProject,
  inspectOwner,
  draftRunbook,
  publishRunbook,
  getIssuePanelData,
  assignIssueBackup,
  getBylineData,
  requestSopCoOwnerReview,
} from './service.js';

const resolver = new Resolver();
const actorFromContext = (context) =>
  context && context.accountId ? `user:${context.accountId}` : 'Handoff Radar User';

// --- Jira Project Page resolvers ---
resolver.define('scanProject', async ({ payload, context }) => {
  const projectKey =
    (payload && payload.projectKey) ||
    (context && context.extension && context.extension.project && context.extension.project.key) ||
    'OPS';
  return scanProject({
    projectKey,
    spaceKey: payload && payload.spaceKey ? payload.spaceKey : '',
    useDemo: Boolean(payload && payload.useDemo),
  });
});

resolver.define('draftRunbook', async ({ payload, context }) => {
  const projectKey =
    (payload && payload.projectKey) ||
    (context && context.extension && context.extension.project && context.extension.project.key) ||
    'OPS';
  return draftRunbook({
    projectKey,
    ownerQuery: payload && payload.ownerQuery,
    spaceKey: payload && payload.spaceKey ? payload.spaceKey : '',
    reason: payload && payload.reason ? payload.reason : 'Planned Leave / Continuity Coverage',
    requestedBy: actorFromContext(context),
    useDemo: Boolean(payload && payload.useDemo),
  });
});

resolver.define('publishRunbook', async ({ payload, context }) => {
  const projectKey =
    (payload && payload.projectKey) ||
    (context && context.extension && context.extension.project && context.extension.project.key) ||
    'OPS';
  return publishRunbook({
    projectKey,
    ownerQuery: payload && payload.ownerQuery,
    spaceKey: payload && payload.spaceKey ? payload.spaceKey : '',
    backupOwnerQuery: payload && payload.backupOwnerQuery ? payload.backupOwnerQuery : '',
    reason: payload && payload.reason ? payload.reason : 'Planned Leave / Continuity Coverage',
    requestedBy: actorFromContext(context),
    useDemo: Boolean(payload && payload.useDemo),
  });
});

// --- Jira Issue Panel resolvers ---
resolver.define('issuePanelData', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key || '';
  const projectKey = context?.extension?.project?.key || issueKey.split('-')[0] || 'OPS';
  return getIssuePanelData({ issueKey, projectKey });
});

resolver.define('assignBackup', async ({ payload, context }) => {
  const issueKey = (payload && payload.issueKey) || context?.extension?.issue?.key || '';
  return assignIssueBackup({
    issueKey,
    backupOwnerName: payload && payload.backupOwnerName,
    note: payload && payload.note ? payload.note : '',
    actor: actorFromContext(context),
  });
});

// --- Confluence Content Byline resolvers ---
resolver.define('bylineData', async ({ context }) => {
  const pageId = String(context?.extension?.content?.id || '');
  return getBylineData({ pageId });
});

resolver.define('requestCoOwner', async ({ payload, context }) => {
  const pageId = String((payload && payload.pageId) || context?.extension?.content?.id || '');
  return requestSopCoOwnerReview({
    pageId,
    coMaintainerName: payload && payload.coMaintainerName,
    actor: actorFromContext(context),
  });
});

export const handler = resolver.getDefinitions();

// --- Rovo Agent & Rovo MCP Actions ---
export const actionScanProjectRisk = async (payload) => {
  const { report } = await scanProject({
    projectKey: payload.projectKey,
    spaceKey: payload.spaceKey || '',
  });
  return {
    projectKey: report.projectKey,
    spaceKey: report.spaceKey,
    sourceInfo: report.sourceInfo,
    summary: report.summary,
    owners: report.owners.map((o) => ({
      displayName: o.displayName,
      department: o.department,
      riskScore: o.riskScore,
      riskTier: o.riskTier.code,
      openIssueCount: o.openIssueCount,
      highPriorityCount: o.highPriorityCount,
      soleOwnerSopCount: o.soleOwnerSopCount,
      recommendedBackup: o.recommendedBackup
        ? `${o.recommendedBackup.displayName} (${o.recommendedBackup.overlapScore}% overlap)`
        : 'None',
    })),
    unassignedStaleBlockers: report.unassignedStaleBlockers,
  };
};

export const actionInspectOwnerRisk = async (payload) => {
  return inspectOwner({
    projectKey: payload.projectKey,
    ownerQuery: payload.ownerQuery,
    spaceKey: payload.spaceKey || '',
  });
};

export const actionDraftHandoffPlan = async (payload, context) => {
  const result = await draftRunbook({
    projectKey: payload.projectKey,
    ownerQuery: payload.ownerQuery,
    spaceKey: payload.spaceKey || '',
    reason: payload.reason || 'Planned Leave / Continuity Coverage',
    requestedBy: actorFromContext(context),
  });
  return {
    requiresHumanConfirmation: true,
    nextStep: result.nextStep,
    title: result.runbook.title,
    spaceKey: result.runbook.spaceKey,
    ownerDisplayName: result.runbook.ownerDisplayName,
    riskScore: result.runbook.riskScore,
    recommendedBackup: result.runbook.recommendedBackup,
    checklist: result.runbook.checklist,
    markdownPreview: result.runbook.markdownPreview,
  };
};

export const actionCreateHandoffRunbook = async (payload, context) => {
  return publishRunbook({
    projectKey: payload.projectKey,
    ownerQuery: payload.ownerQuery,
    spaceKey: payload.spaceKey,
    backupOwnerQuery: payload.backupOwnerQuery || '',
    reason: payload.reason || 'Planned Leave / Continuity Coverage',
    requestedBy: actorFromContext(context),
  });
};

export const actionAssignBackupOwner = async (payload, context) => {
  return assignIssueBackup({
    issueKey: payload.issueKey,
    backupOwnerName: payload.backupOwnerName,
    note: payload.note || '',
    actor: actorFromContext(context),
  });
};
