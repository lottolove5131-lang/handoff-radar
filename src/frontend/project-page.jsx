import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { RiskLozenge, SourceLozenge } from './common.jsx';

const RISK_FILTERS = ['ALL', 'CRITICAL', 'HIGH', 'MODERATE', 'HEALTHY'];

const App = () => {
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [spaceInput, setSpaceInput] = useState('');
  const [useDemo, setUseDemo] = useState(false);
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');

  const [draftState, setDraftState] = useState(null);
  const [handoffReason, setHandoffReason] = useState('Year-End Leave / Continuity Coverage');
  const [busyAction, setBusyAction] = useState(false);

  const loadScan = async ({ nextSpace = spaceInput, nextDemo = useDemo } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke('scanProject', {
        spaceKey: nextSpace,
        useDemo: nextDemo,
      });
      setPayload(res);
      if (!nextSpace && res?.report?.spaceKey) {
        setSpaceInput(res.report.spaceKey);
      }
    } catch (e) {
      setError(String(e && e.message ? e.message : e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadScan({ nextSpace: '', nextDemo: false });
  }, []);

  const handleDraftRunbook = async (ownerDisplayName) => {
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await invoke('draftRunbook', {
        ownerQuery: ownerDisplayName,
        spaceKey: spaceInput,
        reason: handoffReason,
        useDemo: Boolean(payload?.report?.sourceInfo?.isDemoData),
      });
      setDraftState(res);
    } catch (e) {
      setError(String(e && e.message ? e.message : e));
    } finally {
      setBusyAction(false);
    }
  };

  const handlePublishRunbook = async () => {
    if (!draftState?.runbook) return;
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await invoke('publishRunbook', {
        ownerQuery: draftState.runbook.ownerDisplayName,
        spaceKey: spaceInput || draftState.runbook.spaceKey,
        reason: handoffReason,
        useDemo: Boolean(payload?.report?.sourceInfo?.isDemoData),
      });
      setDraftState(null);
      setNotice({
        title: `Published Handoff Runbook: ${res.published.title}`,
        url: res.published.url,
        spaceKey: res.published.spaceKey,
      });
      await loadScan({ nextSpace: spaceInput, nextDemo: useDemo });
    } catch (e) {
      setError(String(e && e.message ? e.message : e));
    } finally {
      setBusyAction(false);
    }
  };

  if (loading && !payload) {
    return <Spinner label="Scanning Jira work items, Confluence SOPs, and Teamwork Graph signals..." />;
  }

  const report = payload?.report;
  const auditLog = payload?.auditLog || [];

  const departments = ['ALL', ...Array.from(new Set((report?.owners || []).map((o) => o.department).filter(Boolean)))];

  const filteredOwners = (report?.owners || []).filter((o) => {
    if (riskFilter !== 'ALL' && o.riskTier.code !== riskFilter) return false;
    if (deptFilter !== 'ALL' && o.department !== deptFilter) return false;
    return true;
  });

  const ownerRows = filteredOwners.map((o) => ({
    key: o.accountId,
    cells: [
      {
        key: 'owner',
        content: (
          <Stack space="space.025">
            <Strong>{o.displayName}</Strong>
            <Text>{o.department}</Text>
          </Stack>
        ),
      },
      {
        key: 'risk',
        content: <RiskLozenge score={o.riskScore} tier={o.riskTier} />,
      },
      {
        key: 'jira',
        content: (
          <Text>
            {`${o.openIssueCount} open (${o.highPriorityCount} high · ${o.openSharePct}%)`}
          </Text>
        ),
      },
      {
        key: 'sops',
        content:
          o.soleOwnerSopCount > 0 ? (
            <Lozenge appearance="removed">{`${o.soleOwnerSopCount} sole-owner`}</Lozenge>
          ) : (
            <Lozenge appearance="success">0 sole-owner</Lozenge>
          ),
      },
      {
        key: 'backup',
        content: o.recommendedBackup ? (
          <Stack space="space.025">
            <Strong>{o.recommendedBackup.displayName}</Strong>
            <Text>{`${o.recommendedBackup.overlapScore}% overlap · ${o.recommendedBackup.capacityStatus}`}</Text>
          </Stack>
        ) : (
          <Lozenge appearance="removed">No backup found</Lozenge>
        ),
      },
      {
        key: 'action',
        content: (
          <Button
            appearance={o.riskScore >= 75 ? 'primary' : 'default'}
            isDisabled={busyAction}
            onClick={() => handleDraftRunbook(o.displayName)}
          >
            Generate Handoff Runbook
          </Button>
        ),
      },
    ],
  }));

  const unassignedRows = (report?.unassignedStaleBlockers || []).map((u) => ({
    key: u.key,
    cells: [
      { key: 'k', content: <Strong>{u.key}</Strong> },
      { key: 's', content: <Text>{u.summary}</Text> },
      { key: 'd', content: <Text>{u.department}</Text> },
      { key: 'p', content: <Lozenge appearance="removed">{u.priority}</Lozenge> },
      { key: 'age', content: <Text>{`${u.staleDays}d untouched`}</Text> },
    ],
  }));

  const auditRows = auditLog.map((entry) => ({
    key: entry.id || `${entry.timestamp}-${entry.ownerDisplayName}`,
    cells: [
      { key: 'when', content: <Text>{String(entry.timestamp || '').slice(0, 16).replace('T', ' ')}</Text> },
      { key: 'act', content: <Lozenge appearance="inprogress">{entry.action}</Lozenge> },
      { key: 'own', content: <Text>{entry.ownerDisplayName || entry.issueKey || entry.pageId || '-'}</Text> },
      { key: 'bak', content: <Text>{entry.backupDisplayName || '-'}</Text> },
      {
        key: 'lnk',
        content: entry.pageUrl ? (
          <Link href={entry.pageUrl} openNewTab>
            {entry.pageTitle || 'Open Runbook'}
          </Link>
        ) : (
          <Text>{entry.reason || '-'}</Text>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.250">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Heading as="h2">{`Handoff Radar — ${report?.projectName || report?.projectKey || 'Project'}`}</Heading>
          <Text>
            Detect Single-Owner Knowledge Silos (Bus Factor = 1) across Jira and Confluence before vacations, parental leave, or offboarding.
          </Text>
        </Stack>
        <Inline space="space.100" alignBlock="center">
          <SourceLozenge sourceInfo={report?.sourceInfo} />
          <Button
            appearance="subtle"
            isDisabled={loading}
            onClick={() => {
              const next = !useDemo;
              setUseDemo(next);
              loadScan({ nextSpace: spaceInput, nextDemo: next });
            }}
          >
            {useDemo ? 'Switch to Live Site' : 'Preview Sample Business Team'}
          </Button>
          <Button appearance="primary" isDisabled={loading} onClick={() => loadScan()}>
            Rescan
          </Button>
        </Inline>
      </Inline>

      {error && (
        <SectionMessage appearance="error" title="Handoff Radar Error">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {notice && (
        <SectionMessage appearance="success" title={notice.title}>
          <Inline space="space.100" alignBlock="center">
            <Text>{`Saved to Confluence space ${notice.spaceKey} and recorded in the Forge audit trail.`}</Text>
            {notice.url && (
              <Link href={notice.url} openNewTab>
                Open Handoff Runbook
              </Link>
            )}
          </Inline>
        </SectionMessage>
      )}

      {report?.sourceInfo?.fallbackReason && (
        <SectionMessage appearance="information" title="Data Source Notice">
          <Text>{report.sourceInfo.fallbackReason}</Text>
        </SectionMessage>
      )}

      {/* Summary KPI Strip */}
      {report && (
        <Inline space="space.200">
          <Box padding="space.150" backgroundColor="color.background.neutral">
            <Stack space="space.050">
              <Text>Project Bus Factor</Text>
              <Inline space="space.100" alignBlock="center">
                <Heading as="h3">{String(report.summary.projectBusFactor)}</Heading>
                <RiskLozenge tier={report.summary.overallHealth} />
              </Inline>
            </Stack>
          </Box>
          <Box padding="space.150" backgroundColor="color.background.neutral">
            <Stack space="space.050">
              <Text>Critical Owners (&ge;75)</Text>
              <Inline space="space.100" alignBlock="center">
                <Heading as="h3">{String(report.summary.criticalOwnerCount)}</Heading>
                <Badge appearance="important">{report.summary.highRiskOwnerCount} high+</Badge>
              </Inline>
            </Stack>
          </Box>
          <Box padding="space.150" backgroundColor="color.background.neutral">
            <Stack space="space.050">
              <Text>Sole-Owner SOPs</Text>
              <Inline space="space.100" alignBlock="center">
                <Heading as="h3">{String(report.summary.soleOwnerSopCount)}</Heading>
                <Text>{`of ${report.summary.totalPagesAnalyzed} scanned`}</Text>
              </Inline>
            </Stack>
          </Box>
          <Box padding="space.150" backgroundColor="color.background.neutral">
            <Stack space="space.050">
              <Text>Unassigned Blockers</Text>
              <Heading as="h3">{String(report.summary.unassignedStaleBlockerCount)}</Heading>
            </Stack>
          </Box>
        </Inline>
      )}

      {/* Controls & Filters */}
      <Inline space="space.150" alignBlock="end">
        <Stack space="space.050">
          <Text>Confluence SOP Space Key</Text>
          <Textfield
            name="spaceKey"
            value={spaceInput}
            placeholder="e.g. OPS or HR"
            onChange={(e) => setSpaceInput(e.target.value)}
          />
        </Stack>
        <Stack space="space.050">
          <Text>Handoff Reason</Text>
          <Textfield
            name="reason"
            value={handoffReason}
            placeholder="Annual Leave / Parental Leave / Offboarding"
            onChange={(e) => setHandoffReason(e.target.value)}
          />
        </Stack>
        <Button onClick={() => loadScan({ nextSpace: spaceInput, nextDemo: useDemo })}>
          Apply Space
        </Button>
      </Inline>

      <Inline space="space.100" alignBlock="center">
        <Strong>Risk Filter:</Strong>
        {RISK_FILTERS.map((tier) => (
          <Button
            key={tier}
            appearance={riskFilter === tier ? 'primary' : 'subtle'}
            onClick={() => setRiskFilter(tier)}
          >
            {tier}
          </Button>
        ))}
        <Strong>Team:</Strong>
        {departments.map((dept) => (
          <Button
            key={dept}
            appearance={deptFilter === dept ? 'primary' : 'subtle'}
            onClick={() => setDeptFilter(dept)}
          >
            {dept}
          </Button>
        ))}
      </Inline>

      {/* Human-in-the-Loop Runbook Preview before Publishing */}
      {draftState?.runbook && (
        <SectionMessage appearance="warning" title={`Review Handoff Runbook Draft — ${draftState.runbook.ownerDisplayName}`}>
          <Stack space="space.150">
            <Text>
              {`Target Confluence Space: ${spaceInput || draftState.runbook.spaceKey} · Recommended Backup: ${draftState.runbook.recommendedBackup.displayName} (${draftState.runbook.recommendedBackup.overlapScore}% overlap) · ${draftState.runbook.criticalWorkCount} open tickets · ${draftState.runbook.soleSopCount} sole-owner SOPs.`}
            </Text>
            <Strong>Top 5 Transition Checklist Items:</Strong>
            {draftState.runbook.checklist.map((item, idx) => (
              <Text key={`chk-${idx}`}>{`${idx + 1}. ${item}`}</Text>
            ))}
            <Inline space="space.100">
              <Button appearance="primary" isDisabled={busyAction} onClick={handlePublishRunbook}>
                Confirm &amp; Publish to Confluence
              </Button>
              <Button appearance="subtle" isDisabled={busyAction} onClick={() => setDraftState(null)}>
                Cancel
              </Button>
            </Inline>
          </Stack>
        </SectionMessage>
      )}

      {/* Bus Factor Risk Heatmap Table */}
      <Stack space="space.100">
        <Heading as="h3">Bus Factor Risk Heatmap</Heading>
        <DynamicTable
          head={{
            cells: [
              { key: 'owner', content: 'Owner & Function' },
              { key: 'risk', content: 'Bus Factor Risk' },
              { key: 'jira', content: 'Jira Workload' },
              { key: 'sops', content: 'Confluence SOPs' },
              { key: 'backup', content: 'Recommended Backup' },
              { key: 'action', content: 'Handoff Action' },
            ],
          }}
          rows={ownerRows}
          emptyView={<Text>No team members match the current filter.</Text>}
        />
      </Stack>

      {/* Unassigned Stale Blockers */}
      {unassignedRows.length > 0 && (
        <Stack space="space.100">
          <Heading as="h3">Unassigned Urgent / Stale Blockers</Heading>
          <DynamicTable
            head={{
              cells: [
                { key: 'k', content: 'Issue' },
                { key: 's', content: 'Summary' },
                { key: 'd', content: 'Function' },
                { key: 'p', content: 'Priority' },
                { key: 'age', content: 'Staleness' },
              ],
            }}
            rows={unassignedRows}
          />
        </Stack>
      )}

      {/* Audit Trail */}
      {auditRows.length > 0 && (
        <Stack space="space.100">
          <Heading as="h3">Recent Handoff Audit Trail (Forge Storage)</Heading>
          <DynamicTable
            head={{
              cells: [
                { key: 'when', content: 'Timestamp (UTC)' },
                { key: 'act', content: 'Event' },
                { key: 'own', content: 'Owner / Target' },
                { key: 'bak', content: 'Backup' },
                { key: 'lnk', content: 'Runbook / Notes' },
              ],
            }}
            rows={auditRows}
          />
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<App />);
