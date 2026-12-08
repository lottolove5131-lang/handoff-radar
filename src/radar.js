/**
 * Handoff Radar — Pure Bus Factor & Operational Continuity Engine
 *
 * Zero side effects, zero external network calls, 100% deterministic and unit-testable.
 * Computes single-owner knowledge silos (Bus Factor = 1) across Jira issues,
 * Confluence operational SOPs/runbooks, and Atlassian Teamwork Graph signals.
 */

const HIGH_PRIORITIES = new Set(['highest', 'high', 'critical', 'blocker', 'urgent', 'p0', 'p1']);
const DONE_STATUS_CATEGORIES = new Set(['done', 'complete', 'completed', 'closed', 'resolved']);
const BLOCKED_HINTS = ['blocked', 'waiting', 'on hold', 'pending approval', 'escalated'];

const DEPARTMENT_KEYWORDS = [
  { name: 'Finance', keywords: ['finance', 'payroll', 'month-end', 'close', 'ap', 'ar', 'invoice', 'tax', 'budget', 'audit', 'reconciliation', 'treasury', 'billing'] },
  { name: 'HR', keywords: ['hr', 'onboarding', 'offboarding', 'benefits', 'recruiting', 'people', 'leave', 'pto', 'handbook', 'compensation', 'employee'] },
  { name: 'Legal', keywords: ['legal', 'contract', 'msa', 'dpa', 'nda', 'compliance', 'gdpr', 'privacy', 'procurement', 'redline', 'vendor-agreement'] },
  { name: 'Support', keywords: ['support', 'escalation', 'sla', 'tier-2', 'customer', 'incident', 'renewal', 'churn', 'zendesk', 'ticket'] },
  { name: 'Ops', keywords: ['ops', 'operations', 'facility', 'security', 'vendor', 'access', 'it-ops', 'provisioning', 'runbook', 'sop'] },
];

export const RISK_TIERS = {
  CRITICAL: { code: 'CRITICAL', label: 'Critical (Bus Factor = 1)', appearance: 'removed', minScore: 75 },
  HIGH: { code: 'HIGH', label: 'High Silo Risk', appearance: 'moved', minScore: 50 },
  MODERATE: { code: 'MODERATE', label: 'Moderate Watchlist', appearance: 'inprogress', minScore: 25 },
  HEALTHY: { code: 'HEALTHY', label: 'Healthy Coverage', appearance: 'success', minScore: 0 },
};

export function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function escapeHtml(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function classifyRiskTier(score) {
  if (score >= 75) return RISK_TIERS.CRITICAL;
  if (score >= 50) return RISK_TIERS.HIGH;
  if (score >= 25) return RISK_TIERS.MODERATE;
  return RISK_TIERS.HEALTHY;
}

export function daysSince(isoDate, nowMs) {
  if (!isoDate) return 0;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.floor((nowMs - parsed) / (1000 * 60 * 60 * 24)));
}

export function daysUntil(isoDate, nowMs) {
  if (!isoDate) return null;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return null;
  return Math.ceil((parsed - nowMs) / (1000 * 60 * 60 * 24));
}

export function isIssueOpen(issue) {
  const cat = String(issue.statusCategory || '').trim().toLowerCase();
  const status = String(issue.status || '').trim().toLowerCase();
  if (DONE_STATUS_CATEGORIES.has(cat)) return false;
  if (DONE_STATUS_CATEGORIES.has(status)) return false;
  return true;
}

export function isHighPriority(issue) {
  const p = String(issue.priority || '').trim().toLowerCase();
  return HIGH_PRIORITIES.has(p);
}

export function isBlockedStatus(issue) {
  const status = String(issue.status || '').trim().toLowerCase();
  const labels = (issue.labels || []).map((l) => String(l).toLowerCase());
  return BLOCKED_HINTS.some((hint) => status.includes(hint) || labels.some((l) => l.includes(hint)));
}

export function detectDepartment(item) {
  const explicit = item.department && String(item.department).trim();
  if (explicit) return explicit;
  const haystack = [
    item.summary || item.title || '',
    ...(item.labels || []),
    ...(item.components || []),
    item.spaceKey || '',
  ]
    .join(' ')
    .toLowerCase();

  let bestDept = 'Operations';
  let bestScore = 0;

  for (const dept of DEPARTMENT_KEYWORDS) {
    let score = 0;
    for (const kw of dept.keywords) {
      const pattern = new RegExp(`(^|[^a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
      if (pattern.test(haystack)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDept = dept.name;
    }
  }
  return bestDept;
}

export function normalizePerson(person) {
  if (!person) return null;
  const accountId = String(person.accountId || person.id || '').trim();
  const displayName = String(person.displayName || person.name || accountId || 'Unknown').trim();
  if (!accountId && !displayName) return null;
  return {
    accountId: accountId || `name:${displayName.toLowerCase().replace(/\s+/g, '-')}`,
    displayName,
    role: person.role || '',
    department: person.department || '',
  };
}

/**
 * Analyze a single Confluence SOP/runbook page for owner concentration (Bus Factor = 1).
 */
export function analyzePageConcentration(page, issues = [], graphSignals = null, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const contributors = Array.isArray(page.contributors) && page.contributors.length > 0
    ? page.contributors.map((c) => ({
        ...normalizePerson(c),
        edits: Math.max(1, Number(c.edits || 1)),
      }))
    : page.owner
      ? [{ ...normalizePerson(page.owner), edits: Math.max(1, Number(page.versionCount || 1)) }]
      : [];

  const totalEdits = contributors.reduce((sum, c) => sum + c.edits, 0) || 1;
  const sorted = [...contributors].sort((a, b) => b.edits - a.edits);
  const primary = sorted[0] || null;
  const primaryShare = primary ? primary.edits / totalEdits : 0;
  const distinctContributors = sorted.length;
  const isSoleOwner = distinctContributors <= 1 || primaryShare >= 0.85;
  const staleDays = daysSince(page.updatedAt, nowMs);

  const pageTokens = String(page.title || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
  const pageLabels = new Set((page.labels || []).map((l) => String(l).toLowerCase()));

  const relatedOpenIssues = issues.filter((issue) => {
    if (!isIssueOpen(issue)) return false;
    if ((issue.linkedPageIds || []).map(String).includes(String(page.id))) return true;
    const issueLabels = (issue.labels || []).map((l) => String(l).toLowerCase());
    if (issueLabels.some((l) => pageLabels.has(l))) return true;
    const summaryLower = String(issue.summary || '').toLowerCase();
    const hits = pageTokens.filter((tok) => summaryLower.includes(tok));
    return hits.length >= 2;
  });

  // Page risk score (0-100)
  let riskScore = 0;
  if (distinctContributors <= 1) riskScore += 55;
  else if (primaryShare >= 0.85) riskScore += 42;
  else if (distinctContributors === 2) riskScore += 18;
  else riskScore += 5;

  if (relatedOpenIssues.length >= 3) riskScore += 20;
  else if (relatedOpenIssues.length >= 1) riskScore += 12;

  if (staleDays >= 90) riskScore += 20;
  else if (staleDays >= 45) riskScore += 12;
  else if (staleDays >= 21) riskScore += 5;

  const isOperational = ['sop', 'runbook', 'playbook', 'payroll', 'close', 'onboarding', 'escalation', 'contract', 'policy']
    .some((kw) => String(page.title || '').toLowerCase().includes(kw) || pageLabels.has(kw));
  if (isOperational && isSoleOwner) riskScore += 5;

  riskScore = clamp(riskScore);
  const tier = classifyRiskTier(riskScore);

  // Suggested co-maintainer from secondary editors, related issue commenters, or TWG edges
  const candidateScores = new Map();
  const addCandidate = (person, pts, reason) => {
    const norm = normalizePerson(person);
    if (!norm || (primary && norm.accountId === primary.accountId)) return;
    const prev = candidateScores.get(norm.accountId) || { ...norm, score: 0, reasons: [] };
    prev.score += pts;
    if (reason && !prev.reasons.includes(reason)) prev.reasons.push(reason);
    candidateScores.set(norm.accountId, prev);
  };

  for (const co of sorted.slice(1)) {
    addCandidate(co, 45 + Math.min(25, co.edits * 5), `Co-edited this page (${co.edits} revisions)`);
  }
  for (const issue of relatedOpenIssues) {
    if (issue.assignee) addCandidate(issue.assignee, 25, `Owns related ticket ${issue.key}`);
    for (const collab of issue.collaborators || []) {
      addCandidate(collab, 15, `Collaborated on ${issue.key}`);
    }
  }
  if (graphSignals && Array.isArray(graphSignals.edges) && primary) {
    for (const edge of graphSignals.edges) {
      if (edge.fromAccountId === primary.accountId && edge.toUser) {
        addCandidate(edge.toUser, Math.round((edge.weight || 0.5) * 30), `Teamwork Graph: ${edge.relation || 'co-worker'}`);
      } else if (edge.toAccountId === primary.accountId && edge.fromUser) {
        addCandidate(edge.fromUser, Math.round((edge.weight || 0.5) * 30), `Teamwork Graph: ${edge.relation || 'co-worker'}`);
      }
    }
  }

  const recommendedCoMaintainers = [...candidateScores.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((c) => ({
      accountId: c.accountId,
      displayName: c.displayName,
      overlapScore: clamp(c.score),
      reasons: c.reasons.slice(0, 3),
    }));

  return {
    pageId: String(page.id),
    title: page.title || 'Untitled SOP',
    spaceKey: page.spaceKey || '',
    url: page.url || '',
    department: detectDepartment(page),
    primaryOwner: primary,
    primarySharePct: Math.round(primaryShare * 100),
    distinctContributors,
    totalEdits,
    isSoleOwner,
    busFactor: distinctContributors <= 1 || primaryShare >= 0.85 ? 1 : Math.min(distinctContributors, 3),
    staleDays,
    updatedAt: page.updatedAt || null,
    relatedOpenIssueKeys: relatedOpenIssues.map((i) => i.key),
    riskScore,
    riskTier: tier,
    contributors: sorted.map((c) => ({
      accountId: c.accountId,
      displayName: c.displayName,
      edits: c.edits,
      sharePct: Math.round((c.edits / totalEdits) * 100),
    })),
    recommendedCoMaintainers,
  };
}

/**
 * Recommend ranked backup owners for a target owner using co-contributor overlap,
 * shared domain/department context, Teamwork Graph edges, and inverse workload headroom.
 */
export function recommendBackupOwners(targetAccountId, { peopleMap, openIssues, pages, graphSignals, baseWorkloadScores }) {
  const targetIssues = openIssues.filter((i) => i.assignee && i.assignee.accountId === targetAccountId);
  const targetDepartments = new Set(targetIssues.map((i) => detectDepartment(i)));
  const targetLabels = new Set(targetIssues.flatMap((i) => (i.labels || []).map((l) => String(l).toLowerCase())));
  const targetPages = pages.filter((p) => (p.contributors || []).some((c) => c.accountId === targetAccountId));

  const candidates = [];

  for (const [candidateId, person] of peopleMap.entries()) {
    if (candidateId === targetAccountId) continue;

    let sopOverlapPts = 0;
    let jiraOverlapPts = 0;
    let twgOverlapPts = 0;
    const reasons = [];

    // 1. Shared Confluence SOP co-editing (up to 35 pts)
    const sharedSops = [];
    for (const page of targetPages) {
      const hasCandidate = (page.contributors || []).some((c) => c.accountId === candidateId);
      if (hasCandidate) sharedSops.push(page.title);
    }
    if (sharedSops.length > 0) {
      sopOverlapPts = Math.min(35, 18 + (sharedSops.length - 1) * 10);
      reasons.push(`Co-edited ${sharedSops.length} shared SOP${sharedSops.length > 1 ? 's' : ''}`);
    }

    // 2. Shared Jira collaboration: comments, reporters, watchers, department/labels (up to 35 pts)
    let directCollabCount = 0;
    for (const issue of targetIssues) {
      const collabIds = (issue.collaborators || []).map((c) => normalizePerson(c)?.accountId).filter(Boolean);
      const reporterId = normalizePerson(issue.reporter)?.accountId;
      if (collabIds.includes(candidateId) || reporterId === candidateId) {
        directCollabCount += 1;
      }
    }
    const candidateIssues = openIssues.filter((i) => i.assignee && i.assignee.accountId === candidateId);
    const sharedDeptCount = candidateIssues.filter((i) => targetDepartments.has(detectDepartment(i))).length;
    const sharedLabelCount = candidateIssues.filter((i) =>
      (i.labels || []).some((l) => targetLabels.has(String(l).toLowerCase()))
    ).length;

    if (directCollabCount > 0) {
      jiraOverlapPts += Math.min(24, directCollabCount * 9);
      reasons.push(`Active collaborator on ${directCollabCount} of owner's open tickets`);
    }
    if (sharedDeptCount > 0 || sharedLabelCount > 0) {
      jiraOverlapPts += Math.min(11, sharedDeptCount * 4 + sharedLabelCount * 3);
      const sharedDept = [...targetDepartments].find((d) =>
        candidateIssues.some((i) => detectDepartment(i) === d)
      );
      if (sharedDept) reasons.push(`Works in ${sharedDept} workflow`);
    }
    jiraOverlapPts = Math.min(35, jiraOverlapPts);

    // 3. Teamwork Graph relationship strength (up to 20 pts)
    if (graphSignals && Array.isArray(graphSignals.edges)) {
      let edgeWeightSum = 0;
      const relations = new Set();
      for (const edge of graphSignals.edges) {
        const matches =
          (edge.fromAccountId === targetAccountId && edge.toAccountId === candidateId) ||
          (edge.fromAccountId === candidateId && edge.toAccountId === targetAccountId);
        if (matches) {
          edgeWeightSum += Number(edge.weight || 0.5);
          if (edge.relation) relations.add(edge.relation);
        }
      }
      if (edgeWeightSum > 0) {
        twgOverlapPts = Math.min(20, Math.round(edgeWeightSum * 14));
        reasons.push(`Teamwork Graph link (${[...relations].slice(0, 2).join(', ') || 'shared team'})`);
      }
    }

    // 4. Capacity headroom (up to 10 pts) — avoid suggesting already overloaded teammates
    const candidateLoad = baseWorkloadScores.get(candidateId) || 0;
    const headroomPts = candidateLoad >= 75 ? 1 : candidateLoad >= 50 ? 5 : 10;
    const capacityStatus = candidateLoad >= 75 ? 'Overloaded' : candidateLoad >= 50 ? 'Busy' : 'Available';

    const overlapScore = clamp(sopOverlapPts + jiraOverlapPts + twgOverlapPts + headroomPts);
    if (overlapScore <= 10 && reasons.length === 0) {
      reasons.push('Same project team member with available capacity');
    }

    candidates.push({
      accountId: candidateId,
      displayName: person.displayName,
      department: person.department || (candidateIssues[0] ? detectDepartment(candidateIssues[0]) : 'Operations'),
      overlapScore,
      capacityStatus,
      candidateBaseLoad: candidateLoad,
      reasons: reasons.slice(0, 3),
    });
  }

  return candidates.sort((a, b) => {
    if (b.overlapScore !== a.overlapScore) return b.overlapScore - a.overlapScore;
    return a.candidateBaseLoad - b.candidateBaseLoad;
  });
}

/**
 * Compute full Project + Space Bus Factor Risk Report.
 */
export function computeBusFactorReport({
  projectKey = 'OPS',
  projectName = '',
  spaceKey = '',
  issues = [],
  pages = [],
  graphSignals = null,
  now = new Date(),
  sourceInfo = { mode: 'rest-fallback', teamworkGraphAvailable: false, isDemoData: false },
}) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const generatedAt = new Date(nowMs).toISOString();

  // Normalize issues & pages
  const normalizedIssues = (issues || []).map((issue) => ({
    ...issue,
    key: String(issue.key || ''),
    summary: String(issue.summary || 'Untitled work item'),
    assignee: normalizePerson(issue.assignee),
    reporter: normalizePerson(issue.reporter),
    collaborators: (issue.collaborators || []).map(normalizePerson).filter(Boolean),
    labels: Array.isArray(issue.labels) ? issue.labels : [],
    components: Array.isArray(issue.components) ? issue.components : [],
    linkedPageIds: Array.isArray(issue.linkedPageIds) ? issue.linkedPageIds : [],
    department: detectDepartment(issue),
    isOpen: isIssueOpen(issue),
    isHighPriority: isHighPriority(issue),
    isBlocked: isBlockedStatus(issue),
    staleDays: daysSince(issue.updatedAt, nowMs),
    dueInDays: daysUntil(issue.dueDate, nowMs),
  }));

  const openIssues = normalizedIssues.filter((i) => i.isOpen);
  const normalizedPages = (pages || []).map((page) => {
    const analysis = analyzePageConcentration(page, normalizedIssues, graphSignals, nowMs);
    return {
      ...page,
      id: String(page.id),
      contributors: analysis.contributors,
      analysis,
    };
  });

  // Collect all active people from issues, pages, and TWG graph signals
  const peopleMap = new Map();
  const registerPerson = (p, fallbackDept) => {
    const norm = normalizePerson(p);
    if (!norm) return;
    const existing = peopleMap.get(norm.accountId);
    if (!existing) {
      peopleMap.set(norm.accountId, { ...norm, department: norm.department || fallbackDept || '' });
    } else if (!existing.department && (norm.department || fallbackDept)) {
      existing.department = norm.department || fallbackDept;
    }
  };

  for (const issue of normalizedIssues) {
    registerPerson(issue.assignee, issue.department);
    registerPerson(issue.reporter, issue.department);
    for (const c of issue.collaborators) registerPerson(c, issue.department);
  }
  for (const page of normalizedPages) {
    for (const c of page.contributors) registerPerson(c, page.analysis.department);
  }
  if (graphSignals && Array.isArray(graphSignals.edges)) {
    for (const edge of graphSignals.edges) {
      if (edge.fromUser) registerPerson(edge.fromUser);
      if (edge.toUser) registerPerson(edge.toUser);
    }
  }

  // Unassigned stale or high-priority blockers
  const unassignedIssues = openIssues.filter((i) => !i.assignee);
  const unassignedStaleBlockers = unassignedIssues.filter(
    (i) => i.isHighPriority || i.isBlocked || i.staleDays >= 7
  );

  const totalOpenAssigned = openIssues.filter((i) => i.assignee).length || 1;
  const totalSoleOwnerPages = normalizedPages.filter((p) => p.analysis.isSoleOwner);

  // First pass: calculate base workload scores (excluding backupGap) so backup recommendations know who is overloaded
  const rawMetricsByPerson = new Map();
  const baseWorkloadScores = new Map();

  for (const [accountId, person] of peopleMap.entries()) {
    const ownedOpen = openIssues.filter((i) => i.assignee && i.assignee.accountId === accountId);
    const ownedHighPriority = ownedOpen.filter((i) => i.isHighPriority);
    const ownedDueSoon = ownedOpen.filter((i) => i.dueInDays !== null && i.dueInDays <= 7);
    const ownedStaleOrBlocked = ownedOpen.filter((i) => i.staleDays >= 14 || i.isBlocked);
    const ownedSoleSops = normalizedPages.filter(
      (p) => p.analysis.isSoleOwner && p.analysis.primaryOwner && p.analysis.primaryOwner.accountId === accountId
    );
    const ownedCoSops = normalizedPages.filter(
      (p) => !p.analysis.isSoleOwner && p.contributors.some((c) => c.accountId === accountId)
    );

    const openShare = ownedOpen.length / totalOpenAssigned;

    // 1. Ticket Concentration (0-30)
    const ticketConcentration = ownedOpen.length === 0
      ? 0
      : clamp(openShare * 48 + Math.min(12, ownedOpen.length * 2.5), 0, 30);

    // 2. Critical Workload (0-25)
    const criticalWorkload = clamp(ownedHighPriority.length * 7 + ownedDueSoon.length * 4, 0, 25);

    // 3. Sole-Owner SOPs (0-25)
    const soleOwnerSops = clamp(ownedSoleSops.length * 10, 0, 25);

    // 4. Stale / Blocked items (0-10)
    const blockerStaleness = clamp(ownedStaleOrBlocked.length * 4, 0, 10);

    const baseScore = clamp(ticketConcentration + criticalWorkload + soleOwnerSops + blockerStaleness, 0, 90);

    // Determine primary department for person
    const deptCounts = new Map();
    for (const i of ownedOpen) deptCounts.set(i.department, (deptCounts.get(i.department) || 0) + 1);
    for (const p of ownedSoleSops) deptCounts.set(p.analysis.department, (deptCounts.get(p.analysis.department) || 0) + 1);
    const topDept = [...deptCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || person.department || 'Operations';

    rawMetricsByPerson.set(accountId, {
      person: { ...person, department: topDept },
      ownedOpen,
      ownedHighPriority,
      ownedDueSoon,
      ownedStaleOrBlocked,
      ownedSoleSops,
      ownedCoSops,
      openSharePct: Math.round(openShare * 100),
      breakdown: {
        ticketConcentration,
        criticalWorkload,
        soleOwnerSops,
        blockerStaleness,
        backupGap: 0,
      },
      baseScore,
    });
    baseWorkloadScores.set(accountId, baseScore);
  }

  // Second pass: backup recommendations + final risk score
  const owners = [];
  for (const [accountId, metrics] of rawMetricsByPerson.entries()) {
    const hasOwnedAssets = metrics.ownedOpen.length > 0 || metrics.ownedSoleSops.length > 0;
    const backupCandidates = recommendBackupOwners(accountId, {
      peopleMap,
      openIssues,
      pages: normalizedPages,
      graphSignals,
      baseWorkloadScores,
    });
    const topBackup = backupCandidates[0] || null;

    // 5. Backup Gap (0-10): only penalized when the person actually holds open work or sole SOPs
    let backupGap = 0;
    if (hasOwnedAssets) {
      if (!topBackup) backupGap = 10;
      else if (topBackup.overlapScore < 35) backupGap = 10;
      else if (topBackup.overlapScore < 55) backupGap = 6;
      else if (topBackup.overlapScore < 70) backupGap = 3;
      else backupGap = 0;
    }

    const riskScore = clamp(metrics.baseScore + backupGap, 0, 100);
    const riskTier = classifyRiskTier(riskScore);

    // Sort critical issues for display
    const criticalWork = [...metrics.ownedOpen]
      .sort((a, b) => {
        const prioDiff = Number(b.isHighPriority) - Number(a.isHighPriority);
        if (prioDiff !== 0) return prioDiff;
        const dueA = a.dueInDays == null ? 999 : a.dueInDays;
        const dueB = b.dueInDays == null ? 999 : b.dueInDays;
        if (dueA !== dueB) return dueA - dueB;
        return b.staleDays - a.staleDays;
      })
      .map((i) => ({
        key: i.key,
        summary: i.summary,
        status: i.status || 'Open',
        priority: i.priority || 'Medium',
        dueDate: i.dueDate || null,
        dueInDays: i.dueInDays,
        staleDays: i.staleDays,
        isHighPriority: i.isHighPriority,
        isBlocked: i.isBlocked,
        department: i.department,
        url: i.url || '',
      }));

    const soleSops = metrics.ownedSoleSops.map((p) => ({
      pageId: p.analysis.pageId,
      title: p.analysis.title,
      spaceKey: p.analysis.spaceKey,
      url: p.analysis.url,
      primarySharePct: p.analysis.primarySharePct,
      staleDays: p.analysis.staleDays,
      relatedOpenIssueKeys: p.analysis.relatedOpenIssueKeys,
    }));

    owners.push({
      accountId,
      displayName: metrics.person.displayName,
      department: metrics.person.department,
      riskScore,
      riskTier,
      busFactorOne: riskScore >= 75 || (metrics.ownedSoleSops.length >= 2 && metrics.ownedHighPriority.length >= 2),
      openIssueCount: metrics.ownedOpen.length,
      highPriorityCount: metrics.ownedHighPriority.length,
      dueSoonCount: metrics.ownedDueSoon.length,
      staleOrBlockedCount: metrics.ownedStaleOrBlocked.length,
      soleOwnerSopCount: metrics.ownedSoleSops.length,
      coMaintainedSopCount: metrics.ownedCoSops.length,
      openSharePct: metrics.openSharePct,
      breakdown: {
        ...metrics.breakdown,
        backupGap,
      },
      recommendedBackup: topBackup,
      backupCandidates: backupCandidates.slice(0, 3),
      criticalWork,
      soleSops,
    });
  }

  owners.sort((a, b) => {
    if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
    return b.highPriorityCount - a.highPriorityCount;
  });

  // Compute project-level Bus Factor: minimum people covering >= 50% of combined critical risk units
  const totalRiskUnits = owners.reduce(
    (sum, o) => sum + o.highPriorityCount * 2 + o.soleOwnerSopCount * 2 + o.openIssueCount,
    0
  );
  let projectBusFactor = owners.length;
  if (totalRiskUnits > 0) {
    let running = 0;
    let count = 0;
    const sortedByAssets = [...owners].sort(
      (a, b) =>
        (b.highPriorityCount * 2 + b.soleOwnerSopCount * 2 + b.openIssueCount) -
        (a.highPriorityCount * 2 + a.soleOwnerSopCount * 2 + a.openIssueCount)
    );
    for (const o of sortedByAssets) {
      running += o.highPriorityCount * 2 + o.soleOwnerSopCount * 2 + o.openIssueCount;
      count += 1;
      if (running >= totalRiskUnits * 0.5) {
        projectBusFactor = count;
        break;
      }
    }
  }

  // Department summary
  const deptMap = new Map();
  for (const o of owners) {
    if (o.openIssueCount === 0 && o.soleOwnerSopCount === 0) continue;
    const entry = deptMap.get(o.department) || {
      department: o.department,
      ownerCount: 0,
      criticalOwners: 0,
      openIssues: 0,
      soleOwnerSops: 0,
      maxRiskScore: 0,
    };
    entry.ownerCount += 1;
    if (o.riskScore >= 75) entry.criticalOwners += 1;
    entry.openIssues += o.openIssueCount;
    entry.soleOwnerSops += o.soleOwnerSopCount;
    entry.maxRiskScore = Math.max(entry.maxRiskScore, o.riskScore);
    deptMap.set(o.department, entry);
  }

  const criticalOwners = owners.filter((o) => o.riskScore >= 75);
  const highRiskOwners = owners.filter((o) => o.riskScore >= 50);

  return {
    projectKey,
    projectName: projectName || projectKey,
    spaceKey: spaceKey || normalizedPages[0]?.spaceKey || '',
    generatedAt,
    sourceInfo: {
      mode: sourceInfo.mode || 'rest-fallback',
      teamworkGraphAvailable: Boolean(sourceInfo.teamworkGraphAvailable),
      teamworkGraphEdges: graphSignals?.edges?.length || 0,
      isDemoData: Boolean(sourceInfo.isDemoData),
      fallbackReason: sourceInfo.fallbackReason || null,
    },
    summary: {
      projectBusFactor,
      totalOpenIssues: openIssues.length,
      totalHighPriorityOpen: openIssues.filter((i) => i.isHighPriority).length,
      totalPagesAnalyzed: normalizedPages.length,
      soleOwnerSopCount: totalSoleOwnerPages.length,
      unassignedStaleBlockerCount: unassignedStaleBlockers.length,
      criticalOwnerCount: criticalOwners.length,
      highRiskOwnerCount: highRiskOwners.length,
      overallHealth:
        criticalOwners.length > 0 || (totalRiskUnits > 0 && projectBusFactor <= 1)
          ? RISK_TIERS.CRITICAL
          : highRiskOwners.length > 0
            ? RISK_TIERS.HIGH
            : unassignedStaleBlockers.length > 0
              ? RISK_TIERS.MODERATE
              : RISK_TIERS.HEALTHY,
    },
    owners,
    soleOwnerPages: totalSoleOwnerPages.map((p) => p.analysis),
    unassignedStaleBlockers: unassignedStaleBlockers.map((i) => ({
      key: i.key,
      summary: i.summary,
      priority: i.priority || 'Medium',
      status: i.status || 'Open',
      staleDays: i.staleDays,
      department: i.department,
      url: i.url || '',
    })),
    departments: [...deptMap.values()].sort((a, b) => b.maxRiskScore - a.maxRiskScore),
  };
}

/**
 * Analyze risk context for a single Jira issue (used in jira:issuePanel).
 */
export function analyzeIssueRisk(issueKey, report, backupRecord = null) {
  const keyUpper = String(issueKey || '').toUpperCase();
  const owner = report.owners.find((o) => o.criticalWork.some((w) => w.key.toUpperCase() === keyUpper)) || null;
  const issueItem = owner
    ? owner.criticalWork.find((w) => w.key.toUpperCase() === keyUpper)
    : report.unassignedStaleBlockers.find((u) => u.key.toUpperCase() === keyUpper) || null;

  const isUnassigned = !owner;
  const riskScore = owner ? owner.riskScore : issueItem ? 68 : 20;
  const riskTier = classifyRiskTier(riskScore);

  const warnings = [];
  if (isUnassigned) {
    warnings.push('This work item is currently unassigned and risks slipping through operational handoffs.');
  } else {
    if (owner.riskScore >= 75) {
      warnings.push(
        `${owner.displayName} has a CRITICAL Bus Factor risk (${owner.riskScore}/100) holding ${owner.openSharePct}% of open project work and ${owner.soleOwnerSopCount} sole-owner SOPs.`
      );
    } else if (owner.riskScore >= 50) {
      warnings.push(
        `${owner.displayName} has elevated single-owner concentration (${owner.riskScore}/100) across ${owner.openIssueCount} open items.`
      );
    }
    if (owner.soleOwnerSopCount > 0) {
      warnings.push(`${owner.soleOwnerSopCount} operational SOP(s) depend solely on ${owner.displayName}.`);
    }
    if (issueItem && issueItem.dueInDays !== null && issueItem.dueInDays <= 7) {
      warnings.push(`Deadline approaching in ${Math.max(0, issueItem.dueInDays)} day(s). Confirm backup coverage immediately.`);
    }
    if (issueItem && issueItem.staleDays >= 14) {
      warnings.push(`No updates for ${issueItem.staleDays} days — verify current status before handoff.`);
    }
  }

  return {
    issueKey: keyUpper,
    projectKey: report.projectKey,
    spaceKey: report.spaceKey,
    isUnassigned,
    riskScore,
    riskTier,
    owner: owner
      ? {
          accountId: owner.accountId,
          displayName: owner.displayName,
          department: owner.department,
          openIssueCount: owner.openIssueCount,
          highPriorityCount: owner.highPriorityCount,
          soleOwnerSopCount: owner.soleOwnerSopCount,
          openSharePct: owner.openSharePct,
        }
      : null,
    recommendedBackup: owner ? owner.recommendedBackup : report.owners[report.owners.length - 1] || null,
    backupCandidates: owner ? owner.backupCandidates : [],
    assignedBackup: backupRecord || null,
    warnings,
    sourceInfo: report.sourceInfo,
  };
}

/**
 * Find an owner inside a computed report by accountId or fuzzy displayName match.
 */
export function findOwnerInReport(report, ownerQuery) {
  if (!report || !Array.isArray(report.owners)) return null;
  const q = String(ownerQuery || '').trim().toLowerCase();
  if (!q) return report.owners[0] || null;
  return (
    report.owners.find((o) => o.accountId.toLowerCase() === q) ||
    report.owners.find((o) => o.displayName.toLowerCase() === q) ||
    report.owners.find((o) => o.displayName.toLowerCase().includes(q)) ||
    null
  );
}

/**
 * Build a complete Confluence Handoff Runbook in Storage HTML, ADF JSON, and Markdown.
 */
export function buildHandoffRunbook({
  owner,
  report,
  backupOverride = null,
  reason = 'Planned Leave / Continuity Coverage',
  requestedBy = 'Team Lead',
  now = new Date(),
  spaceKey = '',
}) {
  if (!owner) {
    throw new Error('Cannot build Handoff Runbook without an owner profile.');
  }

  const nowDate = now instanceof Date ? now : new Date(now);
  const dateStamp = nowDate.toISOString().slice(0, 10);
  const generatedIso = nowDate.toISOString();
  const targetSpaceKey = spaceKey || report.spaceKey || 'OPS';

  const primaryBackup = backupOverride
    ? {
        accountId: backupOverride.accountId || '',
        displayName: backupOverride.displayName || String(backupOverride),
        overlapScore: backupOverride.overlapScore ?? 100,
        capacityStatus: backupOverride.capacityStatus || 'Confirmed',
        reasons: backupOverride.reasons || ['Explicitly confirmed by team lead'],
      }
    : owner.recommendedBackup || {
        accountId: '',
        displayName: 'Unassigned — Select Backup Immediately',
        overlapScore: 0,
        capacityStatus: 'Action Required',
        reasons: ['No co-contributor overlap detected in current project'],
      };

  const secondaryBackup = (owner.backupCandidates || []).find(
    (c) => c.displayName !== primaryBackup.displayName
  ) || null;

  const topWork = (owner.criticalWork || []).slice(0, 8);
  const soleSops = (owner.soleSops || []).slice(0, 8);

  // Dynamically generate Top 5 Transition Checklist Items tailored to this person's real operational footprint
  const checklist = [];
  if (topWork[0]) {
    checklist.push(
      `Walk ${primaryBackup.displayName} through highest-priority ticket ${topWork[0].key} ("${topWork[0].summary}") and confirm next deadline/escalation path.`
    );
  } else {
    checklist.push(`Confirm active queue handoff with ${primaryBackup.displayName} in Jira project ${report.projectKey}.`);
  }

  if (soleSops.length > 0) {
    const sopNames = soleSops.slice(0, 2).map((s) => `"${s.title}"`).join(' and ');
    checklist.push(
      `Complete co-maintainer walkthrough for ${soleSops.length} sole-owner SOP${soleSops.length > 1 ? 's' : ''} (${sopNames}) and grant edit verification to ${primaryBackup.displayName}.`
    );
  } else {
    checklist.push(`Verify ${primaryBackup.displayName} has edit access to all linked Confluence SOPs in space ${targetSpaceKey}.`);
  }

  const staleItems = topWork.filter((w) => w.staleDays >= 14 || w.isBlocked);
  if (staleItems.length > 0) {
    checklist.push(
      `Unblock or document current waiting state on ${staleItems.length} stale/blocked item(s): ${staleItems.slice(0, 3).map((s) => s.key).join(', ')}.`
    );
  } else {
    checklist.push(`Post latest status updates and pending external dependencies on all ${owner.openIssueCount} open Jira tickets.`);
  }

  checklist.push(
    `Confirm approval delegates, vendor/external contacts, and access permissions for ${owner.department} workflows (0-downtime coverage).`
  );
  checklist.push(
    `Schedule a 15-minute return-to-office debrief with ${primaryBackup.displayName} and update the Handoff Radar audit log.`
  );

  const title = `Handoff Runbook: ${owner.displayName} (${report.projectKey}) — ${dateStamp}`;
  const statusMacroColor =
    owner.riskScore >= 75 ? 'Red' : owner.riskScore >= 50 ? 'Yellow' : owner.riskScore >= 25 ? 'Blue' : 'Green';

  const sourceLabel = report.sourceInfo?.teamworkGraphAvailable
    ? `Atlassian Teamwork Graph (${report.sourceInfo.teamworkGraphEdges} edges) + Jira/Confluence APIs`
    : 'Jira Cloud REST v3 + Confluence Cloud REST v2 (Teamwork Graph ready)';

  // 1. Confluence Storage Format (XHTML)
  const workRowsHtml = topWork.length
    ? topWork
        .map(
          (w) => `<tr>
<td><strong>${escapeHtml(w.key)}</strong></td>
<td>${escapeHtml(w.summary)}</td>
<td>${escapeHtml(w.priority)}</td>
<td>${escapeHtml(w.status)}</td>
<td>${escapeHtml(w.dueDate || 'No due date')}</td>
<td>${w.staleDays}d</td>
</tr>`
        )
        .join('\n')
    : `<tr><td colspan="6">No open in-flight Jira issues found for this owner.</td></tr>`;

  const sopRowsHtml = soleSops.length
    ? soleSops
        .map(
          (s) => `<tr>
<td>${s.url ? `<a href="${escapeHtml(s.url)}">${escapeHtml(s.title)}</a>` : escapeHtml(s.title)}</td>
<td>${escapeHtml(s.spaceKey || targetSpaceKey)}</td>
<td>${s.primarySharePct}% single-author</td>
<td>${s.staleDays}d ago</td>
<td>${escapeHtml((s.relatedOpenIssueKeys || []).join(', ') || 'General SOP')}</td>
</tr>`
        )
        .join('\n')
    : `<tr><td colspan="5">No sole-owner Confluence SOPs detected for this owner.</td></tr>`;

  const checklistHtml = checklist
    .map(
      (item, idx) => `<ac:task>
<ac:task-id>${idx + 1}</ac:task-id>
<ac:task-status>incomplete</ac:task-status>
<ac:task-body>${escapeHtml(item)}</ac:task-body>
</ac:task>`
    )
    .join('\n');

  const storageHtml = `<ac:structured-macro ac:name="info"><ac:rich-text-body>
<p><strong>Handoff Radar — Operational Continuity Runbook</strong> | Reason: <strong>${escapeHtml(reason)}</strong> | Risk Tier: <ac:structured-macro ac:name="status"><ac:parameter ac:name="colour">${statusMacroColor}</ac:parameter><ac:parameter ac:name="title">${escapeHtml(owner.riskTier.code)} (${owner.riskScore}/100)</ac:parameter></ac:structured-macro></p>
<p>Primary Owner: <strong>${escapeHtml(owner.displayName)}</strong> (${escapeHtml(owner.department)}) &rarr; Recommended Backup: <strong>${escapeHtml(primaryBackup.displayName)}</strong> (${primaryBackup.overlapScore}% overlap, ${escapeHtml(primaryBackup.capacityStatus)})</p>
</ac:rich-text-body></ac:structured-macro>

<h2>1. Risk &amp; Coverage Summary</h2>
<table>
<tbody>
<tr><th>Metric</th><th>Value</th><th>Risk Component</th></tr>
<tr><td>Bus Factor Risk Score</td><td><strong>${owner.riskScore} / 100</strong> (${escapeHtml(owner.riskTier.label)})</td><td>Ticket concentration: ${owner.breakdown.ticketConcentration}/30 · Critical load: ${owner.breakdown.criticalWorkload}/25</td></tr>
<tr><td>Open Jira Workload</td><td>${owner.openIssueCount} open (${owner.highPriorityCount} High/Highest, ${owner.openSharePct}% of project)</td><td>Stale/blocked: ${owner.breakdown.blockerStaleness}/10</td></tr>
<tr><td>Sole-Owner Confluence SOPs</td><td>${owner.soleOwnerSopCount} Bus Factor = 1 page(s)</td><td>SOP concentration: ${owner.breakdown.soleOwnerSops}/25</td></tr>
<tr><td>Recommended Primary Backup</td><td><strong>${escapeHtml(primaryBackup.displayName)}</strong> (${primaryBackup.overlapScore}% overlap)</td><td>Backup gap penalty: ${owner.breakdown.backupGap}/10 · ${escapeHtml((primaryBackup.reasons || []).join('; '))}</td></tr>
<tr><td>Secondary Backup</td><td>${secondaryBackup ? `${escapeHtml(secondaryBackup.displayName)} (${secondaryBackup.overlapScore}% overlap)` : 'None identified'}</td><td>Capacity: ${secondaryBackup ? escapeHtml(secondaryBackup.capacityStatus) : 'N/A'}</td></tr>
</tbody>
</table>

<h2>2. Critical In-Flight Jira Work</h2>
<table>
<tbody>
<tr><th>Key</th><th>Summary</th><th>Priority</th><th>Status</th><th>Due Date</th><th>Last Updated</th></tr>
${workRowsHtml}
</tbody>
</table>

<h2>3. Sole-Owner Operational SOPs &amp; Runbooks (Bus Factor = 1)</h2>
<table>
<tbody>
<tr><th>Page Title</th><th>Space</th><th>Ownership</th><th>Last Updated</th><th>Related Tickets</th></tr>
${sopRowsHtml}
</tbody>
</table>

<h2>4. Top 5 Transition Checklist</h2>
<ac:task-list>
${checklistHtml}
</ac:task-list>

<h2>5. Audit Trail &amp; Governance</h2>
<ul>
<li><strong>Generated At:</strong> ${escapeHtml(generatedIso)}</li>
<li><strong>Requested By:</strong> ${escapeHtml(requestedBy)}</li>
<li><strong>Jira Project / Confluence Space:</strong> ${escapeHtml(report.projectKey)} / ${escapeHtml(targetSpaceKey)}</li>
<li><strong>Signal Source:</strong> ${escapeHtml(sourceLabel)}</li>
<li><strong>Data Residency:</strong> Runs on Atlassian — zero external servers or third-party data transfer.</li>
</ul>`;

  // 2. Atlassian Document Format (ADF JSON) — valid for Jira comments and ADF consumers
  const adfDocument = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: title }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: `Owner: ${owner.displayName} (${owner.department}) | Bus Factor Risk: `, marks: [{ type: 'strong' }] },
          { type: 'text', text: `${owner.riskScore}/100 (${owner.riskTier.code})` },
          { type: 'text', text: ` | Recommended Backup: ${primaryBackup.displayName} (${primaryBackup.overlapScore}% overlap)` },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Top 5 Transition Checklist' }],
      },
      {
        type: 'bulletList',
        content: checklist.map((item) => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: item }] }],
        })),
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: `Audit Trail: Generated ${generatedIso} by ${requestedBy} via Handoff Radar (${sourceLabel}).`,
            marks: [{ type: 'em' }],
          },
        ],
      },
    ],
  };

  // 3. Markdown Preview (used by Rovo Agent for human confirmation before publishing)
  const markdownPreview = [
    `# ${title}`,
    '',
    `- **Owner:** ${owner.displayName} (${owner.department})`,
    `- **Bus Factor Risk Score:** **${owner.riskScore}/100 (${owner.riskTier.label})**`,
    `- **Reason:** ${reason}`,
    `- **Recommended Primary Backup:** ${primaryBackup.displayName} (${primaryBackup.overlapScore}% co-contributor overlap, ${primaryBackup.capacityStatus})`,
    secondaryBackup ? `- **Secondary Backup:** ${secondaryBackup.displayName} (${secondaryBackup.overlapScore}% overlap)` : null,
    `- **Data Source:** ${sourceLabel}`,
    '',
    `## Critical In-Flight Work (${topWork.length})`,
    ...(topWork.length
      ? topWork.map((w) => `- **${w.key}** [${w.priority} | ${w.status}] ${w.summary}${w.dueDate ? ` (Due: ${w.dueDate})` : ''}`)
      : ['- No open in-flight Jira issues.']),
    '',
    `## Sole-Owner Operational SOPs (${soleSops.length})`,
    ...(soleSops.length
      ? soleSops.map((s) => `- **${s.title}** (${s.primarySharePct}% single-author, updated ${s.staleDays}d ago)`)
      : ['- No sole-owner SOPs detected.']),
    '',
    '## Top 5 Transition Checklist',
    ...checklist.map((item, i) => `${i + 1}. [ ] ${item}`),
    '',
    `> **Audit Trail:** Prepared at ${generatedIso} for ${requestedBy}. Confirm to publish to Confluence space \`${targetSpaceKey}\`.`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  return {
    title,
    spaceKey: targetSpaceKey,
    ownerAccountId: owner.accountId,
    ownerDisplayName: owner.displayName,
    riskScore: owner.riskScore,
    riskTier: owner.riskTier,
    recommendedBackup: primaryBackup,
    secondaryBackup,
    criticalWorkCount: topWork.length,
    soleSopCount: soleSops.length,
    checklist,
    storageHtml,
    adfDocument,
    markdownPreview,
    auditTrail: {
      generatedAt: generatedIso,
      requestedBy,
      reason,
      projectKey: report.projectKey,
      spaceKey: targetSpaceKey,
      sourceMode: report.sourceInfo?.mode || 'rest-fallback',
    },
  };
}
