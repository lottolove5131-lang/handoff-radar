import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  DynamicTable,
  Inline,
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

const App = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [coOwnerInput, setCoOwnerInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke('bylineData');
      setData(res);
      const suggested = res?.analysis?.recommendedCoMaintainers?.[0]?.displayName;
      if (suggested && !coOwnerInput) setCoOwnerInput(suggested);
    } catch (e) {
      setError(String(e && e.message ? e.message : e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRequestCoOwner = async () => {
    if (!coOwnerInput.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await invoke('requestCoOwner', { coMaintainerName: coOwnerInput.trim() });
      setNotice(`Co-owner review requested from ${coOwnerInput.trim()} and logged in Handoff Radar.`);
      await load();
    } catch (e) {
      setError(String(e && e.message ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return <Spinner label="Analyzing SOP owner concentration..." />;
  }
  if (error && !data) {
    return (
      <SectionMessage appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  const analysis = data.analysis;
  const rows = (analysis.contributors || []).map((c) => ({
    key: c.accountId,
    cells: [
      { key: 'name', content: <Strong>{c.displayName}</Strong> },
      { key: 'edits', content: <Text>{`${c.edits} revision(s)`}</Text> },
      { key: 'share', content: <Lozenge appearance={c.sharePct >= 85 ? 'removed' : 'success'}>{`${c.sharePct}%`}</Lozenge> },
    ],
  }));

  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <RiskLozenge score={analysis.riskScore} tier={analysis.riskTier} />
          <Lozenge appearance={analysis.isSoleOwner ? 'removed' : 'success'}>
            {analysis.isSoleOwner ? 'Bus Factor = 1 (Sole Author)' : `Bus Factor = ${analysis.busFactor}`}
          </Lozenge>
        </Inline>
        <SourceLozenge sourceInfo={data.sourceInfo} />
      </Inline>

      {notice && (
        <SectionMessage appearance="success">
          <Text>{notice}</Text>
        </SectionMessage>
      )}

      {analysis.isSoleOwner && (
        <SectionMessage appearance="warning" title="Sole-Owner Operational SOP">
          <Text>
            {`${analysis.primaryOwner?.displayName || 'One contributor'} authored ${analysis.primarySharePct}% of revisions on this page (last updated ${analysis.staleDays}d ago). Assign a co-maintainer before leave or handoff.`}
          </Text>
        </SectionMessage>
      )}

      {data.reviewRecord && (
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance="inprogress">Co-Owner Requested</Lozenge>
          <Text>{`${data.reviewRecord.coMaintainerName} (${String(data.reviewRecord.requestedAt || '').slice(0, 10)})`}</Text>
        </Inline>
      )}

      <DynamicTable
        head={{
          cells: [
            { key: 'name', content: 'Contributor' },
            { key: 'edits', content: 'Revisions' },
            { key: 'share', content: 'Ownership Share' },
          ],
        }}
        rows={rows}
      />

      <Inline space="space.100" alignBlock="end">
        <Stack space="space.050">
          <Text>Suggested Co-Maintainer</Text>
          <Textfield
            name="coOwnerInput"
            value={coOwnerInput}
            placeholder="e.g. Priya Nair"
            onChange={(e) => setCoOwnerInput(e.target.value)}
          />
        </Stack>
        <Button appearance="primary" isDisabled={busy || !coOwnerInput.trim()} onClick={handleRequestCoOwner}>
          Request Co-Owner Review
        </Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(<App />);
