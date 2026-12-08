import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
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
  const [backupName, setBackupName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke('issuePanelData');
      setData(res);
      if (res?.recommendedBackup?.displayName && !backupName) {
        setBackupName(res.recommendedBackup.displayName);
      }
    } catch (e) {
      setError(String(e && e.message ? e.message : e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAssignBackup = async () => {
    if (!backupName.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await invoke('assignBackup', {
        backupOwnerName: backupName.trim(),
        note: note.trim(),
      });
      setNotice(
        res.jiraWarning
          ? `Backup owner "${backupName.trim()}" saved in Handoff Radar storage (Jira update note: ${res.jiraWarning}).`
          : `Backup owner "${backupName.trim()}" confirmed, labeled handoff-backup-assigned, and logged on this issue.`
      );
      await load();
    } catch (e) {
      setError(String(e && e.message ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return <Spinner label="Checking Bus Factor risk for this issue..." />;
  }
  if (error && !data) {
    return (
      <SectionMessage appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <RiskLozenge score={data.riskScore} tier={data.riskTier} />
          {data.owner && (
            <Text>{`${data.owner.displayName} (${data.owner.department})`}</Text>
          )}
        </Inline>
        <SourceLozenge sourceInfo={data.sourceInfo} />
      </Inline>

      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {notice && (
        <SectionMessage appearance="success">
          <Text>{notice}</Text>
        </SectionMessage>
      )}

      {data.warnings && data.warnings.length > 0 && (
        <SectionMessage appearance={data.riskScore >= 75 ? 'error' : 'warning'} title="Single-Owner Continuity Alert">
          <Stack space="space.050">
            {data.warnings.map((w, idx) => (
              <Text key={`w-${idx}`}>{`• ${w}`}</Text>
            ))}
          </Stack>
        </SectionMessage>
      )}

      {data.assignedBackup && (
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance="success" isBold>
            Backup Confirmed
          </Lozenge>
          <Strong>{data.assignedBackup.backupOwnerName}</Strong>
          {data.assignedBackup.note && <Text>{`— ${data.assignedBackup.note}`}</Text>}
        </Inline>
      )}

      {data.recommendedBackup && (
        <Stack space="space.050">
          <Text>
            <Strong>Recommended Backup Owner: </Strong>
            {`${data.recommendedBackup.displayName} (${data.recommendedBackup.overlapScore}% overlap · ${data.recommendedBackup.capacityStatus})`}
          </Text>
          {data.recommendedBackup.reasons?.length > 0 && (
            <Text>{`Why: ${data.recommendedBackup.reasons.join(' · ')}`}</Text>
          )}
        </Stack>
      )}

      <Inline space="space.100" alignBlock="end">
        <Stack space="space.050">
          <Text>Backup Owner</Text>
          <Textfield
            name="backupOwnerName"
            value={backupName}
            placeholder="e.g. Priya Nair"
            onChange={(e) => setBackupName(e.target.value)}
          />
        </Stack>
        <Stack space="space.050">
          <Text>Coverage Note (optional)</Text>
          <Textfield
            name="note"
            value={note}
            placeholder="e.g. Covers Dec 18–26 leave"
            onChange={(e) => setNote(e.target.value)}
          />
        </Stack>
        <Button appearance="primary" isDisabled={busy || !backupName.trim()} onClick={handleAssignBackup}>
          Assign Backup Owner
        </Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(<App />);
