import { useState } from "react";
import { Card, Chip, HOT, Json, Notice, OS_LABEL, OutcomeChip, ACTION_LABEL, MODE_LABEL } from "../components/Bits.jsx";
import { RunObservability } from "./RunPanel.jsx";
import { visible } from "../safeText";

const ARTIFACT_STATE = { skill: "info", plugin: "info", "instruction-file": "info", hook: "info" };

export function SensorCards({ info, summary }) {
  return (
    <div className="card-grid" data-testid="sensor-grid">
      {info.catalog.sensors.map((s) => (
        <section key={s.id} className="card card--neutral" data-testid={`sensor-${s.id}`}>
          <p className="kicker">Sensor</p>
          <h3 className="card__title">{s.name}</h3>
          <p className="stat__n" data-testid={`sensor-count-${s.id}`}>{summary.bySensor[s.id] ?? 0}</p>
          <p className="muted">{s.does}</p>
          <Chip state="info" wrap>Ping claim, UNVERIFIED</Chip>
        </section>
      ))}
    </div>
  );
}

export function FindingsTable({ rows }) {
  return (
    <div className="scroll">
      <table className="tbl tbl--wide" data-testid="findings-table">
        <caption className="sr-only">Findings and what policy does with each</caption>
        <thead><tr><th>Endpoint</th><th>Sensor</th><th>AI app</th><th>Group and mode</th><th>Rule</th><th>Surface</th><th>Outcome</th></tr></thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.id} data-testid={`finding-${f.id}`} data-outcome={f.outcome}>
              <td data-label="Endpoint"><strong>{visible(f.endpointName)}</strong><br /><span className="muted">{OS_LABEL[f.os]}</span></td>
              <td data-label="Sensor">{f.sensorName}</td>
              <td data-label="AI app"><strong>{f.appName}</strong><br /><span className="muted">{visible(f.detail)}{f.namespace ? ` Namespace ${f.namespace}, pod ${f.pod}.` : ""}</span></td>
              <td data-label="Group and mode">{visible(f.scopeName)}<br /><span className="muted">{MODE_LABEL[f.mode]}</span></td>
              <td data-label="Rule">{ACTION_LABEL[f.action]}</td>
              <td data-label="Surface">{f.surfaceName || <span className="muted">none</span>}</td>
              <td data-label="Outcome"><OutcomeChip outcome={f.outcome} label={f.outcomeLabel} tone={f.tone} testId={`outcome-${f.id}`} /><br /><span className="muted" data-testid={`note-${f.id}`}>{f.note}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ArtifactsTable({ rows, info }) {
  const typeName = Object.fromEntries(info.catalog.artifactTypes.map((t) => [t.id, t.name.replace(/s$/, "")]));
  return (
    <div className="scroll">
      <table className="tbl tbl--wide" data-testid="artifacts-table">
        <caption className="sr-only">Artifacts found by scanning</caption>
        <thead><tr><th>Kind</th><th>Name and path</th><th>Endpoint</th><th>Flag</th></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} data-testid={`artifact-${a.id}`}>
              <td data-label="Kind"><Chip state={ARTIFACT_STATE[a.type]}>{typeName[a.type]}</Chip></td>
              <td data-label="Name and path"><strong>{visible(a.name)}</strong><br /><span className="muted mono">{visible(a.path)}</span></td>
              <td data-label="Endpoint">{visible(a.endpointName)}</td>
              <td data-label="Flag">{a.flag ? <Chip state="warn" wrap testId={`flag-${a.id}`}>Flagged: {a.flag}</Chip> : <Chip state="none">Nothing flagged</Chip>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DiscoverPage({ lab }) {
  const { fleet, found, info, last } = lab;
  const [scope, setScope] = useState("");
  const enrolled = fleet.counts.enrolled;
  const run = last?.kind === "live" ? last : null;
  const s = found.summary;
  const headline = !run ? null : run.empty
    ? run.reason
    : `Run ${run.runNo}: ${run.summary.findings} findings on ${run.endpoints} endpoints (${run.newFindings} new). ${run.summary.byOutcome.blocked} blocked, ${run.summary.byOutcome["would-block"]} would be blocked, ${run.summary.byOutcome["would-warn"]} would warn. ${run.summary.artifacts} artifacts, ${run.summary.flaggedArtifacts} flagged.`;
  return (
    <div className="stack" data-testid="discover-page">
      <Notice notice={lab.notice} onDismiss={() => lab.setNotice(null)} />
      <Card kicker="Discover and evaluate" title="Run the sensors, then read what policy would do" testId="run-card">
        <div className="filters">
          <label>Group
            <select value={scope} onChange={(e) => setScope(e.target.value)} data-testid="run-scope">
              <option value="">Every group</option>
              {fleet.scopes.map((g) => <option key={g.id} value={g.id}>{visible(g.name)}</option>)}
            </select>
          </label>
        </div>
        <div className="toggles">
          <button type="button" className="primary" data-testid="run" disabled={lab.busy} onClick={() => lab.runLive(scope || undefined)}>{lab.busy ? "Running..." : "Run discovery and evaluate"}</button>
          <span className="muted">Running again finds nothing new: each finding is kept once.</span>
        </div>
        <p role="status" aria-live="polite" data-testid="run-headline" className={headline ? "" : "sr-only"}>{headline}</p>
      </Card>

      {enrolled === 0 && (
        <Card tone="neutral" kicker="Empty" title="Nothing to discover yet" testId="empty-discover">
          <p>No sensor is reporting, because no endpoint is enrolled. A run now answers that plainly and lists nothing. Enroll the fleet on the Enroll page first.</p>
          <a className="button" href="#enroll" data-testid="go-enroll">Go to Enroll</a>
        </Card>
      )}
      {enrolled > 0 && s.findings === 0 && (
        <Card tone="neutral" kicker="Not run yet" title="The endpoints are enrolled, and nothing has been discovered" testId="empty-findings">
          <p>{enrolled} endpoints are enrolled. Press Run to let their sensors report; findings appear here.</p>
        </Card>
      )}

      <section aria-label="The six sensors" className="stack">
        <h2 className="section-h">Six discovery sensors</h2>
        <SensorCards info={info} summary={s} />
      </section>

      {s.findings > 0 && (
        <Card kicker="Findings" title={`${s.findings} findings, and what policy does with each`} testId="findings-card">
          <p className="muted" data-testid="outcome-summary">
            {Object.entries(s.byOutcome).filter(([, n]) => n > 0).map(([k, n]) => `${info.catalog.outcomes[k].label}: ${n}`).join(" · ")}
          </p>
          <FindingsTable rows={found.findings} />
        </Card>
      )}
      {found.artifacts.length > 0 && (
        <Card kicker="Artifact scanning" title={`${found.artifacts.length} artifacts: skills, plugins, instruction files and hooks`} testId="artifacts-card">
          <p className="muted">Found and flagged, not enforced: this lab claims no enforcement on artifacts. The flags are invented examples.</p>
          <ArtifactsTable rows={found.artifacts} info={info} />
        </Card>
      )}
      {run && !run.empty && (
        <Card kicker="Trace" title="The run, hop by hop" testId="run-trace">
          <p className="muted">{run.trace.label}</p>
          <Json value={run.trace} label="Run trace" hot={HOT} testId="run-trace-json" />
        </Card>
      )}
      <RunObservability lab={lab} />
    </div>
  );
}
