/**
 * Live Atlassian Data Collector & Publisher
 * Uses user-scoped Jira Cloud REST v3 and Confluence Cloud REST v2 APIs
 * exclusively via @forge/api (100% Runs on Atlassian — zero external egress).
 */

import api, { route } from '@forge/api';

function extractCollaboratorsFromIssue(rawIssue) {
  const people = [];
  const seen = new Set();
  const add = (u) => {
    if (!u || !u.accountId || seen.has(u.accountId)) return;
    seen.add(u.accountId);
    people.push({
      accountId: u.accountId,
      displayName: u.displayName || u.accountId,
    });
  };

  const fields = rawIssue.fields || {};
  if (fields.reporter) add(fields.reporter);
  if (fields.creator) add(fields.creator);
  const comments = fields.comment && Array.isArray(fields.comment.comments) ? fields.comment.comments : [];
  for (const c of comments.slice(-10)) {
    if (c && c.author) add(c.author);
  }
  return people;
}

export async function fetchProjectIssues(projectKey) {
  const jql = `project = "${String(projectKey).replace(/"/g, '')}" ORDER BY updated DESC`;
  const fields = 'summary,status,priority,assignee,reporter,creator,labels,components,duedate,updated,comment';

  // Jira Cloud v3 /search/jql endpoint (standard modern Jira Cloud API)
  const res = await api.asUser().requestJira(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=60&fields=${fields}`,
    { headers: { Accept: 'application/json' } }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Jira search failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  const rawIssues = Array.isArray(data.issues) ? data.issues : [];

  return rawIssues.map((raw) => {
    const f = raw.fields || {};
    return {
      key: raw.key,
      summary: f.summary || 'Untitled issue',
      status: f.status?.name || 'Open',
      statusCategory: f.status?.statusCategory?.name || f.status?.name || 'To Do',
      priority: f.priority?.name || 'Medium',
      dueDate: f.duedate || null,
      updatedAt: f.updated || null,
      assignee: f.assignee
        ? { accountId: f.assignee.accountId, displayName: f.assignee.displayName }
        : null,
      reporter: f.reporter
        ? { accountId: f.reporter.accountId, displayName: f.reporter.displayName }
        : null,
      collaborators: extractCollaboratorsFromIssue(raw),
      labels: Array.isArray(f.labels) ? f.labels : [],
      components: Array.isArray(f.components) ? f.components.map((c) => c.name).filter(Boolean) : [],
      linkedPageIds: [],
      url: raw.self ? raw.self.replace(/\/rest\/api\/3\/issue\/.*/, `/browse/${raw.key}`) : '',
    };
  });
}

export async function fetchConfluenceSpaces() {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=25`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map((s) => ({
      id: String(s.id),
      key: s.key,
      name: s.name,
    }));
  } catch {
    return [];
  }
}

async function fetchPageVersions(pageId) {
  try {
    const res = await api.asUser().requestConfluence(
      route`/wiki/api/v2/pages/${pageId}/versions?limit=25`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  }
}

function summarizeContributorsFromVersions(versions, fallbackAuthorId) {
  const counts = new Map();
  for (const v of versions || []) {
    const id = v.authorId || (v.by && v.by.accountId) || null;
    if (!id) continue;
    const prev = counts.get(id) || {
      accountId: id,
      displayName: (v.by && v.by.displayName) || id,
      edits: 0,
    };
    prev.edits += 1;
    counts.set(id, prev);
  }
  if (counts.size === 0 && fallbackAuthorId) {
    counts.set(fallbackAuthorId, {
      accountId: fallbackAuthorId,
      displayName: fallbackAuthorId,
      edits: 1,
    });
  }
  return [...counts.values()];
}

export async function fetchSpacePages(spaceKey) {
  try {
    const spaces = await fetchConfluenceSpaces();
    if (spaces.length === 0) return { space: null, pages: [], spaces: [] };

    const chosen =
      (spaceKey && spaces.find((s) => s.key.toLowerCase() === String(spaceKey).toLowerCase())) ||
      spaces[0];

    const res = await api.asUser().requestConfluence(
      route`/wiki/api/v2/spaces/${chosen.id}/pages?limit=20&sort=-modified-date`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return { space: chosen, pages: [], spaces };
    const data = await res.json();
    const rawPages = Array.isArray(data.results) ? data.results : [];

    // Fetch version history for up to 12 most recent pages to identify sole-author SOPs
    const enriched = [];
    for (const p of rawPages.slice(0, 12)) {
      const versions = await fetchPageVersions(p.id);
      const contributors = summarizeContributorsFromVersions(versions, p.authorId || p.ownerId);
      enriched.push({
        id: String(p.id),
        title: p.title || 'Untitled page',
        spaceKey: chosen.key,
        updatedAt: p.version?.createdAt || p.createdAt || null,
        labels: [],
        contributors,
        url: p._links && p._links.webui ? `/wiki${p._links.webui}` : '',
      });
    }
    return { space: chosen, pages: enriched, spaces };
  } catch {
    return { space: null, pages: [], spaces: [] };
  }
}

export async function fetchSingleConfluencePage(pageId) {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Could not load Confluence page ${pageId} (${res.status})`);
  }
  const page = await res.json();
  const versions = await fetchPageVersions(pageId);
  const contributors = summarizeContributorsFromVersions(versions, page.authorId || page.ownerId);
  return {
    id: String(page.id),
    title: page.title || 'Untitled SOP',
    spaceId: String(page.spaceId || ''),
    spaceKey: page.spaceId ? String(page.spaceId) : '',
    updatedAt: page.version?.createdAt || page.createdAt || null,
    labels: [],
    contributors,
    url: page._links && page._links.webui ? `/wiki${page._links.webui}` : '',
  };
}

export async function publishConfluenceRunbookPage({ spaceKey, title, storageHtml }) {
  const spaces = await fetchConfluenceSpaces();
  const targetSpace =
    (spaceKey && spaces.find((s) => s.key.toLowerCase() === String(spaceKey).toLowerCase())) ||
    spaces[0];

  if (!targetSpace) {
    throw new Error(
      `No accessible Confluence space found${spaceKey ? ` matching "${spaceKey}"` : ''}. Create or grant access to a Confluence space first.`
    );
  }

  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      spaceId: targetSpace.id,
      status: 'current',
      title,
      body: {
        representation: 'storage',
        value: storageHtml,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Confluence page creation failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const created = await res.json();
  return {
    pageId: String(created.id),
    title: created.title || title,
    spaceKey: targetSpace.key,
    spaceName: targetSpace.name,
    url: created._links && created._links.webui ? `/wiki${created._links.webui}` : '',
  };
}

export async function recordBackupOnJiraIssue({ issueKey, backupOwnerName, note, actor }) {
  // 1. Add non-destructive handoff label
  const labelRes = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      update: {
        labels: [{ add: 'handoff-backup-assigned' }],
      },
    }),
  });

  if (!labelRes.ok) {
    const errText = await labelRes.text().catch(() => '');
    throw new Error(`Failed to update Jira issue ${issueKey} (${labelRes.status}): ${errText.slice(0, 160)}`);
  }

  // 2. Post structured ADF comment documenting the confirmed backup owner
  const commentAdf = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '[Handoff Radar] Backup Owner Confirmed: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: backupOwnerName },
        ],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: note || `Operational continuity backup registered by ${actor}.`,
          },
        ],
      },
    ],
  };

  await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body: commentAdf }),
  });

  return { issueKey, backupOwnerName, labelAdded: 'handoff-backup-assigned' };
}
