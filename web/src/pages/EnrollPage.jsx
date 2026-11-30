import { useState } from "react";
import { Card, CHANNEL_LABEL, Chip, labTime, Notice, OS_LABEL } from "../components/Bits.jsx";
import { RUN_END, RUN_START, announce } from "../hooks/useLab";
import { postAdvance, postChannel, postDevice, postLink, postRegister, postScope, putEndpointScope } from "../api";
import { visible } from "../safeText";

const ZERO_TOUCH = [
  { id: "jamf", label: "Jamf pushes the agent to its Macs" },
  { id: "intune", label: "Intune pushes the agent to its Windows PCs" },
  { id: "daemonset", label: "The daemon set rolls the node sensor onto the cluster" },
];

function LinkCell({ d, lab }) {
  const l = d.link;
  if (d.enrolled) return <Chip state="ok" testId={`status-${d.id}`}>Enrolled via {CHANNEL_LABEL[d.via] || d.via}</Chip>;
  return (
    <div className="stack">
      <Chip state={l?.state === "issued" ? "info" : l?.state ? "warn" : "none"} testId={`status-${d.id}`}>{l ? (l.state === "issued" ? "Link issued" : l.state === "used" ? "Link used" : "Link expired") : "Not enrolled"}</Chip>
      {l && (
        <p className="muted" data-testid={`link-${d.id}`}>
          <code data-testid={`token-${d.id}`}>{l.token}</code> <span>a lab mock one-time link, not a credential. {l.state === "issued" ? `Expires at lab minute ${labTime(l.expiresAtMs)}.` : ""}</span>
        </p>
      )}
      <div className="toggles">
        <button type="button" data-testid={`issue-${d.id}`} onClick={() => lab.act(() => postLink(d.id))}>{l?.state === "issued" ? "Show the link again" : "Issue link"}</button>
        {l && <button type="button" data-testid={`register-${d.id}`} onClick={() => lab.act(() => postRegister(l.token))}>{l.state === "issued" ? "Agent starts and registers" : "Try the same link again"}</button>}
      </div>
    </div>
  );
}

export default function EnrollPage({ lab }) {
  const { fleet, info } = lab;
  const [name, setName] = useState("");
  const [os, setOs] = useState("windows");
  const [kind, setKind] = useState("workstation");
  const [group, setGroup] = useState("");
  const pending = (ch) => fleet.endpoints.filter((d) => d.channel === ch && !d.enrolled).length;
  const enrolled = fleet.counts.enrolled;
  // One viewer action announces ONE run for Story (never one per setup write).
  const pushAll = async () => {
    announce(RUN_START);
    let ok = false;
    try { ok = true; for (const c of ZERO_TOUCH) { const r = await lab.act(() => postChannel(c.id)); if (!r.ok) return; } } finally { announce(RUN_END, { ok }); }
  };
  const scopesFor = (d) => fleet.scopes.filter((s) => (d.kind === "k8s-node") === (s.kind === "cluster"));
  return (
    <div className="stack" data-testid="enroll-page">
      <Notice notice={lab.notice} onDismiss={() => lab.setNotice(null)} />
      {enrolled === 0 && (
        <Card tone="neutral" kicker="Empty" title="No endpoint is enrolled yet" testId="empty-fleet">
          <p>Nothing is reporting, so there is nothing to discover or enforce. Zero-touch onboarding fixes that without anyone visiting a device: the device manager pushes the agent and a one-time link, and the agent registers when it starts.</p>
          <p className="muted">Press <strong>Push to every managed device</strong>, or issue a link for one device below and register it yourself.</p>
        </Card>
      )}
      <Card kicker="Zero-touch onboarding" title="Push the agent through the device manager" testId="zero-touch">
        <p className="muted">Ping claim, UNVERIFIED on our tenant: Jamf or Intune supplies a one-time onboarding link and the agent registers at startup. The lab's links last 15 lab minutes and work once (lab model).</p>
        <div className="toggles">
          <button type="button" className="primary" data-testid="push-all" disabled={lab.busy} onClick={pushAll}>Push to every managed device</button>
          {ZERO_TOUCH.map((c) => (
            <button key={c.id} type="button" data-testid={`push-${c.id}`} onClick={() => lab.act(() => postChannel(c.id))}>{c.label} ({pending(c.id)} waiting)</button>
          ))}
          <button type="button" data-testid="push-manual" onClick={() => lab.act(() => postChannel("manual"))}>Push to devices outside any manager</button>
        </div>
        <p className="muted">The last button is refused on purpose: a device outside Jamf, Intune and the daemon set gets its link from an administrator, one device at a time.</p>
        <dl className="kv">
          <dt>Enrolled</dt><dd data-testid="enrolled-count">{enrolled} of {fleet.counts.devices} devices</dd>
          <dt>Lab clock</dt><dd data-testid="lab-clock">minute {labTime(fleet.clockMs)}</dd>
        </dl>
        <div className="toggles">
          <button type="button" data-testid="advance-16" onClick={() => lab.act(() => postAdvance(16 * 60_000))}>Advance the lab clock by 16 minutes</button>
          <span className="muted">Moves time only: a link issued before is now expired.</span>
        </div>
      </Card>

      <Card kicker="Managed devices" title="The fleet" testId="fleet-card">
        <div className="scroll">
          <table className="tbl tbl--wide" data-testid="device-table">
            <caption className="sr-only">Managed devices</caption>
            <thead><tr><th>Device</th><th>OS</th><th>Managed by</th><th>Rollout group</th><th>Onboarding</th></tr></thead>
            <tbody>
              {fleet.endpoints.map((d) => (
                <tr key={d.id} data-testid={`device-${d.id}`}>
                  <td data-label="Device"><strong>{visible(d.name)}</strong><br /><span className="muted mono">{visible(d.host)}</span></td>
                  <td data-label="OS">{OS_LABEL[d.os]}{d.kind === "k8s-node" ? ", cluster node" : ""}</td>
                  <td data-label="Managed by">{CHANNEL_LABEL[d.channel]}</td>
                  <td data-label="Rollout group">
                    <select aria-label={`Rollout group of ${visible(d.name)}`} value={d.scopeId} data-testid={`group-${d.id}`} onChange={(e) => lab.act(() => putEndpointScope(d.id, e.target.value))}>
                      {scopesFor(d).map((s) => <option key={s.id} value={s.id}>{visible(s.name)}</option>)}
                    </select>
                  </td>
                  <td data-label="Onboarding"><LinkCell d={d} lab={lab} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="cols">
        <Card kicker="Add to the managed list" title="Add a device" testId="add-device">
          <form className="form" onSubmit={(e) => { e.preventDefault(); lab.act(() => postDevice({ name, os, kind, ...(group ? { scopeId: group } : {}) })).then((r) => { if (r?.ok && !r.dropped) setName(""); }); }}>
            <label>Name<input type="text" value={name} onChange={(e) => setName(e.target.value)} data-testid="device-name" aria-describedby="device-name-hint" /></label>
            <p id="device-name-hint" className="muted">Up to {info.bounds.maxNameChars} characters. Any text is shown as text, never as markup. At most {info.bounds.maxDevices} devices.</p>
            <label>Operating system
              <select value={os} onChange={(e) => { setOs(e.target.value); if (e.target.value !== "linux" && kind === "k8s-node") setKind("workstation"); }} data-testid="device-os">
                {Object.entries(OS_LABEL).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
              </select>
            </label>
            <label>Kind
              <select value={kind} onChange={(e) => { setKind(e.target.value); if (e.target.value === "k8s-node") setOs("linux"); }} data-testid="device-kind">
                <option value="workstation">Workstation</option>
                <option value="k8s-node">Kubernetes node</option>
              </select>
            </label>
            <label>Rollout group
              <select value={group} onChange={(e) => setGroup(e.target.value)} data-testid="device-group">
                <option value="">Default for the kind</option>
                {fleet.scopes.filter((s) => (kind === "k8s-node") === (s.kind === "cluster")).map((s) => <option key={s.id} value={s.id}>{visible(s.name)}</option>)}
              </select>
            </label>
            <div className="toggles"><button type="submit" data-testid="add-device-submit">Add device</button></div>
          </form>
        </Card>
        <NewGroup lab={lab} info={info} />
      </div>
    </div>
  );
}

function NewGroup({ lab, info }) {
  const [name, setName] = useState("");
  return (
    <Card kicker="Scoped rollout" title="Add a rollout group" testId="add-group">
      <p className="muted">A new group starts in audit mode with the starter policy. Enforcement is switched on per group, on the Enforce page. At most {info.bounds.maxScopes} groups.</p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); lab.act(() => postScope(name)).then((r) => { if (r?.ok && !r.dropped) setName(""); }); }}>
        <label>Name<input type="text" value={name} onChange={(e) => setName(e.target.value)} data-testid="group-name" /></label>
        <div className="toggles"><button type="submit" data-testid="add-group-submit">Add group</button></div>
      </form>
    </Card>
  );
}
