/**
 * Forge KVS Persistence — Runs 100% inside Atlassian Forge Storage.
 * Stores Handoff Runbook audit history, issue backup assignments,
 * SOP co-owner review requests, and project-to-space links.
 */

import { kvs } from '@forge/kvs';

const AUDIT_LOG_KEY = 'handoff-radar:audit-log';
const BACKUP_KEY = (issueKey) => `handoff-radar:backup:${String(issueKey).toUpperCase()}`;
const SOP_REVIEW_KEY = (pageId) => `handoff-radar:sop-review:${String(pageId)}`;
const PROJECT_SPACE_KEY = (projectKey) => `handoff-radar:space-map:${String(projectKey).toUpperCase()}`;

export async function getProjectSpaceKey(projectKey) {
  try {
    const saved = await kvs.get(PROJECT_SPACE_KEY(projectKey));
    return saved && saved.spaceKey ? String(saved.spaceKey) : '';
  } catch {
    return '';
  }
}

export async function saveProjectSpaceKey(projectKey, spaceKey) {
  const clean = String(spaceKey || '').trim();
  if (!projectKey || !clean) return;
  await kvs.set(PROJECT_SPACE_KEY(projectKey), {
    spaceKey: clean,
    updatedAt: new Date().toISOString(),
  });
}

export async function getAuditLog(projectKey = null) {
  try {
    const entries = (await kvs.get(AUDIT_LOG_KEY)) || [];
    if (!Array.isArray(entries)) return [];
    if (!projectKey) return entries.slice(0, 20);
    const upper = String(projectKey).toUpperCase();
    return entries.filter((e) => String(e.projectKey || '').toUpperCase() === upper).slice(0, 15);
  } catch {
    return [];
  }
}

export async function appendAuditEntry(entry) {
  try {
    const existing = (await kvs.get(AUDIT_LOG_KEY)) || [];
    const list = Array.isArray(existing) ? existing : [];
    const next = [
      {
        id: `hr-${Date.now()}`,
        timestamp: new Date().toISOString(),
        ...entry,
      },
      ...list,
    ].slice(0, 50);
    await kvs.set(AUDIT_LOG_KEY, next);
    return next[0];
  } catch {
    return entry;
  }
}

export async function getIssueBackupRecord(issueKey) {
  try {
    return (await kvs.get(BACKUP_KEY(issueKey))) || null;
  } catch {
    return null;
  }
}

export async function saveIssueBackupRecord(issueKey, record) {
  const payload = {
    issueKey: String(issueKey).toUpperCase(),
    assignedAt: new Date().toISOString(),
    ...record,
  };
  await kvs.set(BACKUP_KEY(issueKey), payload);
  return payload;
}

export async function getSopReviewRecord(pageId) {
  try {
    return (await kvs.get(SOP_REVIEW_KEY(pageId))) || null;
  } catch {
    return null;
  }
}

export async function saveSopReviewRecord(pageId, record) {
  const payload = {
    pageId: String(pageId),
    requestedAt: new Date().toISOString(),
    ...record,
  };
  await kvs.set(SOP_REVIEW_KEY(pageId), payload);
  return payload;
}
