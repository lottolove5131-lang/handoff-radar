import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  toUserAri,
  buildCollaborationEdgesFromSnapshots,
  fetchTeamworkGraphSignals,
} from '../src/twg.js';

describe('Handoff Radar — Teamwork Graph Adapter & Graceful Fallback', () => {
  it('normalizes Atlassian account IDs to Identity ARIs', () => {
    assert.equal(toUserAri('712020:abc-123'), 'ari:cloud:identity::user/712020:abc-123');
    assert.equal(
      toUserAri('ari:cloud:identity::user/712020:abc-123'),
      'ari:cloud:identity::user/712020:abc-123'
    );
    assert.equal(toUserAri(''), null);
  });

  it('builds weighted collaboration edges when Teamwork Graph returns shared Jira items and Confluence pages', async () => {
    const mockApi = {
      asUser: () => ({
        requestTeamworkGraph: async (_query, { userId }) => ({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              atlassianUser: {
                id: userId,
                name: userId.includes('alex') ? 'Alex Rivera' : 'Priya Nair',
                assignedJiraWorkItems: {
                  edges: [{ node: { id: 'j-1', key: 'NOPS-101', title: 'Q4 Month-End Close' } }],
                },
                contributedConfluencePages: {
                  edges: [{ node: { id: 'p-90001', title: 'SOP: Month-End Close' } }],
                },
              },
            },
          }),
        }),
      }),
    };

    const result = await fetchTeamworkGraphSignals(
      [
        { accountId: 'acc-alex', displayName: 'Alex Rivera' },
        { accountId: 'acc-priya', displayName: 'Priya Nair' },
      ],
      mockApi
    );

    assert.equal(result.available, true);
    assert.equal(result.mode, 'teamwork-graph');
    assert.equal(result.edges.length, 1);
    assert.equal(result.edges[0].fromAccountId, 'acc-alex');
    assert.equal(result.edges[0].toAccountId, 'acc-priya');
    assert.equal(result.edges[0].weight, 0.7);
  });

  it('falls back gracefully without throwing when Teamwork Graph returns 403 Forbidden on a site', async () => {
    let calls = 0;
    const mockApi = {
      asUser: () => ({
        requestTeamworkGraph: async () => {
          calls += 1;
          return { ok: false, status: 403, json: async () => ({}) };
        },
      }),
    };

    const result = await fetchTeamworkGraphSignals(
      [
        { accountId: 'acc-alex', displayName: 'Alex Rivera' },
        { accountId: 'acc-priya', displayName: 'Priya Nair' },
      ],
      mockApi
    );

    assert.equal(result.available, false);
    assert.equal(result.mode, 'rest-fallback');
    assert.deepEqual(result.edges, []);
    assert.equal(calls, 1, 'Should bail fast on 403 instead of hammering all users');
    assert.ok(result.fallbackReason.includes('403'));
  });

  it('falls back gracefully when requestTeamworkGraph throws a runtime error', async () => {
    const mockApi = {
      asUser: () => ({
        requestTeamworkGraph: async () => {
          throw new Error('Teamwork Graph beta not enabled on tenant');
        },
      }),
    };

    const result = await fetchTeamworkGraphSignals(
      [{ accountId: 'acc-alex', displayName: 'Alex Rivera' }],
      mockApi
    );

    assert.equal(result.available, false);
    assert.equal(result.mode, 'rest-fallback');
    assert.ok(result.fallbackReason.includes('not enabled'));
  });

  it('caps edge weight at 1.0 across multiple shared assets', () => {
    const edges = buildCollaborationEdgesFromSnapshots([
      {
        user: { accountId: 'u1', displayName: 'Alex Rivera' },
        workItems: [{ key: 'A-1' }, { key: 'A-2' }],
        pages: [{ id: 'P-1' }, { id: 'P-2' }],
      },
      {
        user: { accountId: 'u2', displayName: 'Priya Nair' },
        workItems: [{ key: 'A-1' }, { key: 'A-2' }],
        pages: [{ id: 'P-1' }, { id: 'P-2' }],
      },
    ]);
    assert.equal(edges.length, 1);
    assert.equal(edges[0].weight, 1);
  });
});
