import React from 'react';
import { Lozenge } from '@forge/react';

export function RiskLozenge({ score, tier }) {
  const code = tier?.code || (score >= 75 ? 'CRITICAL' : score >= 50 ? 'HIGH' : score >= 25 ? 'MODERATE' : 'HEALTHY');
  const appearance =
    code === 'CRITICAL'
      ? 'removed'
      : code === 'HIGH'
        ? 'moved'
        : code === 'MODERATE'
          ? 'inprogress'
          : 'success';

  const label = score != null ? `${code} · ${score}/100` : code;
  return (
    <Lozenge appearance={appearance} isBold={code === 'CRITICAL'}>
      {label}
    </Lozenge>
  );
}

export function SourceLozenge({ sourceInfo }) {
  if (!sourceInfo) return null;
  if (sourceInfo.isDemoData) {
    return <Lozenge appearance="new">Sample: Northstar Ops</Lozenge>;
  }
  if (sourceInfo.teamworkGraphAvailable) {
    return (
      <Lozenge appearance="success" isBold>
        {`Teamwork Graph (${sourceInfo.teamworkGraphEdges || 0} edges)`}
      </Lozenge>
    );
  }
  return <Lozenge appearance="inprogress">Live Jira + Confluence APIs</Lozenge>;
}
