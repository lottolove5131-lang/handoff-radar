/**
 * Atlassian Teamwork Graph Adapter (via @forge/api asUser().requestTeamworkGraph)
 *
 * Executes curated GraphQL queries against Atlassian's Teamwork Graph API using
 * user-scoped permissions. If Teamwork Graph is unavailable or beta scopes are not
 * active on a customer site (e.g., freshly provisioned Free Developer Sites), it
 * degrades gracefully without throwing, letting the REST fallback supply signals.
 */

import api from '@forge/api';

const USER_GRAPH_QUERY = `
  query HandoffRadarUserGraph($userId: ID!) {
    atlassianUser(id: $userId) {
      id
      name
      assignedJiraWorkItems(first: 25) {
        edges {
          node {
            ... on JiraWorkItem {
              id
              key
              title
            }
          }
        }
      }
      contributedConfluencePages(first: 25) {
        edges {
          node {
            ... on ConfluencePage {
              id
              title
            }
          }
        }
      }
    }
  }
`;

/**
 * Convert an Atlassian accountId into a Teamwork Graph Identity ARI if not already an ARI.
 */
export function toUserAri(accountId) {
  const raw = String(accountId || '').trim();
  if (!raw) return null;
  if (raw.startsWith('ari:cloud:identity::user/')) return raw;
  return `ari:cloud:identity::user/${raw}`;
}

/**
 * Normalize Teamwork Graph user-activity snapshots into co-collaboration edges
 * between users who share Jira work items or Confluence pages.
 */
export function buildCollaborationEdgesFromSnapshots(snapshots = []) {
  const assetToUsers = new Map();

  for (const snap of snapshots) {
    if (!snap || !snap.user || !snap.user.accountId) continue;
    const registerAsset = (assetKey, relation) => {
      if (!assetKey) return;
      const list = assetToUsers.get(assetKey) || [];
      if (!list.some((u) => u.user.accountId === snap.user.accountId)) {
        list.push({ user: snap.user, relation });
      }
      assetToUsers.set(assetKey, list);
    };

    for (const item of snap.workItems || []) {
      registerAsset(`jira:${item.key || item.id}`, 'SHARED_JIRA_WORK');
    }
    for (const page of snap.pages || []) {
      registerAsset(`page:${page.id || page.title}`, 'SHARED_CONFLUENCE_SOP');
    }
  }

  const edgeMap = new Map();
  for (const entries of assetToUsers.values()) {
    if (entries.length < 2) continue;
    for (let i = 0; i < entries.length; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) {
        const a = entries[i];
        const b = entries[j];
        const [first, second] =
          a.user.accountId < b.user.accountId ? [a, b] : [b, a];
        const pairKey = `${first.user.accountId}::${second.user.accountId}`;
        const existing = edgeMap.get(pairKey) || {
          fromAccountId: first.user.accountId,
          toAccountId: second.user.accountId,
          fromUser: first.user,
          toUser: second.user,
          relation: first.relation,
          weight: 0,
        };
        existing.weight = Math.min(1, Number((existing.weight + 0.35).toFixed(2)));
        edgeMap.set(pairKey, existing);
      }
    }
  }

  return [...edgeMap.values()];
}

/**
 * Query Teamwork Graph for a bounded list of active project users.
 * Always permission-safe and non-throwing.
 */
export async function fetchTeamworkGraphSignals(users = [], apiClient = api) {
  const uniqueUsers = [];
  const seen = new Set();
  for (const u of users || []) {
    if (!u || !u.accountId || seen.has(u.accountId)) continue;
    seen.add(u.accountId);
    uniqueUsers.push({
      accountId: u.accountId,
      displayName: u.displayName || u.accountId,
      department: u.department || '',
    });
    if (uniqueUsers.length >= 6) break;
  }

  if (uniqueUsers.length === 0) {
    return {
      available: false,
      mode: 'rest-fallback',
      fallbackReason: 'No active users to query in Teamwork Graph',
      edges: [],
      snapshots: [],
    };
  }

  try {
    const userClient = apiClient.asUser();
    if (!userClient || typeof userClient.requestTeamworkGraph !== 'function') {
      return {
        available: false,
        mode: 'rest-fallback',
        fallbackReason: 'requestTeamworkGraph not present in runtime client',
        edges: [],
        snapshots: [],
      };
    }

    const snapshots = [];
    let anySucceeded = false;
    let lastError = null;

    for (const user of uniqueUsers) {
      const userId = toUserAri(user.accountId);
      if (!userId) continue;
      const res = await userClient.requestTeamworkGraph(
        USER_GRAPH_QUERY,
        { userId },
        'HandoffRadarUserGraph'
      );

      if (!res || !res.ok) {
        lastError = `HTTP ${res ? res.status : 'unknown'}`;
        // If first call is 401/403/404, TWG scopes are likely not enabled on this site — bail fast
        if (res && (res.status === 401 || res.status === 403 || res.status === 404)) {
          break;
        }
        continue;
      }

      const body = await res.json();
      if (body && Array.isArray(body.errors) && body.errors.length > 0 && !body.data) {
        lastError = body.errors[0].message || 'GraphQL error';
        break;
      }

      const node = body && body.data && body.data.atlassianUser;
      if (node) {
        anySucceeded = true;
        const workItems = (node.assignedJiraWorkItems?.edges || [])
          .map((e) => e && e.node)
          .filter(Boolean);
        const pages = (node.contributedConfluencePages?.edges || [])
          .map((e) => e && e.node)
          .filter(Boolean);
        snapshots.push({ user, workItems, pages });
      }
    }

    if (!anySucceeded) {
      return {
        available: false,
        mode: 'rest-fallback',
        fallbackReason: lastError || 'Teamwork Graph returned no accessible nodes; using user-scoped REST APIs',
        edges: [],
        snapshots: [],
      };
    }

    const edges = buildCollaborationEdgesFromSnapshots(snapshots);
    return {
      available: true,
      mode: 'teamwork-graph',
      fallbackReason: null,
      edges,
      snapshots,
    };
  } catch (err) {
    return {
      available: false,
      mode: 'rest-fallback',
      fallbackReason: String(err && err.message ? err.message : err),
      edges: [],
      snapshots: [],
    };
  }
}
