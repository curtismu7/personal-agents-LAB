import { useState } from "react";
import { ACTION_LABEL, Card, Chip, MODE_LABEL, Notice } from "../components/Bits.jsx";
import { RUN_END, RUN_START, announce } from "../hooks/useLab";
import { putMode, putNamespace, putRule } from "../api";
import { visible } from "../safeText";

const MODES = ["off", "audit", "enforce"];
const MODE_HELP = {
  off: "Policy is not evaluated. Findings still show, marked Not evaluated.",
  audit: "Policy is evaluated and recorded. Nothing is blocked or shown to anyone.",
  enforce: "Deny rules act on the surface that can reach the finding. Opt-in, after an audit run.",
};

function ScopeCard({ g, lab }) {
  const { info, found } = lab;
  const [optIn, setOptIn] = useState(false);
  const [ns, setNs] = useState("");
  const apps = Object.fromEntries(info.catalog.apps.map((a) => [a.id, a]));
  // Switching a group to Enforce is the viewer action Story waits for: one run announced, whether the lab accepts it or refuses it with a named reason.
  const switchTo = async (m) => {
    if (m !== "enforce") { await lab.act(() => putMode(g.id, m)); return; }
    announce(RUN_START);
    let ok = false;
    try { await lab.act(() => putMode(g.id, m, optIn)); ok = true; } finally { announce(RUN_END, { ok }); }
  };
  const mine = found.findings.filter((f) => f.scopeId === g.id);
  const count = (o) => mine.filter((f) => f.outcome === o).length;
  return (
    <section className="card" data-testid={`group-${g.id}`} data-mode={g.mode}>
      <p className="kicker">{g.kind === "cluster" ? "Cluster group" : "Endpoint group"}</p>
      <h2 className="card__title">{visible(g.name)}</h2>
      <p className="muted" data-testid={`group-counts-${g.id}`}>{g.enrolled} of {g.devices} devices enrolled. Evaluated in audit {g.auditRuns} time{g.auditRuns === 1 ? "" : "s"}.</p>
      <div className="seg" role="group" aria-label={`Mode of ${visible(g.name)}`}>
        {MODES.map((m) => <button key={m} type="button" aria-pressed={g.mode === m} data-testid={`mode-${g.id}-${m}`} onClick={() => switchTo(m)}>{MODE_LABEL[m]}</button>)}
      </div>
      <p className="muted" data-testid={`mode-help-${g.id}`}>{MODE_HELP[g.mode]}</p>
      <label className="check"><input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} data-testid={`optin-${g.id}`} />This group opts in to enforcement</label>
      <p className="muted">Switching to Enforce is refused unless this is ticked, and until a run has evaluated the group in audit (lab rule).</p>
      {mine.length > 0 && (
        <p data-testid={`group-outcomes-${g.id}`}>
          <Chip state="bad">Blocked {count("blocked")}</Chip> <Chip state="warn">Would block {count("would-block")}</Chip> <Chip state="warn">Would warn {count("would-warn")}</Chip> <Chip state="warn">Warned {count("warned")}</Chip> <Chip state="info">Not enforceable {count("not-enforceable")}</Chip>
        </p>
      )}
      <h3 className="panel__sub">Policy for this group</h3>
      <table className="tbl" data-testid={`rules-${g.id}`}>
        <caption className="sr-only">Action per AI app</caption>
        <thead><tr><th>AI app</th><th>Action</th></tr></thead>
        <tbody>
          {g.rules.map((r) => (
            <tr key={r.appId}>
              <td>{apps[r.appId].name}<br /><span className="muted">{apps[r.appId].about}</span></td>
              <td>
                <select aria-label={`Action for ${apps[r.appId].name} in ${visible(g.name)}`} value={r.action} data-testid={`rule-${g.id}-${r.appId}`} onChange={(e) => lab.act(() => putRule(g.id, r.appId, e.target.value))}>
                  {info.catalog.actions.map((a) => <option key={a} value={a}>{ACTION_LABEL[a]}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {g.namespaces && (
        <>
          <h3 className="panel__sub">Namespaces named for enforcement</h3>
          <p className="muted">The cluster acts only in a namespace that is explicitly named. The others are only reported.</p>
          <ul className="plain checklist" data-testid={`namespaces-${g.id}`}>
            {g.namespaces.map((n) => (
              <li key={n.name}><label className="check"><input type="checkbox" checked={n.named} onChange={(e) => lab.act(() => putNamespace(g.id, n.name, e.target.checked))} data-testid={`ns-${g.id}-${n.name}`} />{n.name} {n.named ? "(named: enforced)" : "(not named: reported only)"}</label></li>
            ))}
          </ul>
          <form className="filters" onSubmit={(e) => { e.preventDefault(); lab.act(() => putNamespace(g.id, ns, true)).then((r) => { if (r?.ok && !r.dropped) setNs(""); }); }}>
            <label>Name another namespace<input type="text" value={ns} onChange={(e) => setNs(e.target.value)} data-testid={`ns-new-${g.id}`} /></label>
            <div className="toggles"><button type="submit" data-testid={`ns-add-${g.id}`}>Name it</button></div>
          </form>
        </>
      )}
    </section>
  );
}

export default function EnforcePage({ lab }) {
  const { fleet, info } = lab;
  const bySurface = {};
  for (const s of info.catalog.surfaces) (bySurface[s.group] ||= []).push(s);
  return (
    <div className="stack" data-testid="enforce-page">
      <Notice notice={lab.notice} onDismiss={() => lab.setNotice(null)} />
      <Card tone="neutral" kicker="Opt-in, audit first, one group at a time" title="Enforcement is a deliberate choice" testId="enforce-intro">
        <div className="toggles"><button type="button" className="primary" data-testid="enforce-run" disabled={lab.busy} onClick={() => lab.runLive()}>Run an audit evaluation of every group</button><span className="muted">A group can be switched to Enforce only after a run has evaluated it in audit.</span></div>
        <p>Every group starts in <strong>Audit</strong>. Read what Discover says would happen, then opt one group in to <strong>Enforce</strong>. The others stay as they are. Actions are Allow, Warn, Monitor and Deny. Ping claim, UNVERIFIED on our tenant: enforcement is opt-in and begins in audit mode.</p>
      </Card>
      <div className="cols" data-testid="groups">
        {fleet.scopes.map((g) => <ScopeCard key={g.id} g={g} lab={lab} />)}
      </div>
      <Card kicker="Where it acts" title="The enforcement surfaces" testId="surfaces">
        <p className="muted">These are the surfaces the deck names (UNVERIFIED on our tenant). A deny rule blocks only through a surface that can reach the finding; anything else reads "Not enforceable" with the reason.</p>
        <div className="card-grid">
          {Object.entries(bySurface).map(([group, list]) => (
            <section key={group} className="card card--neutral" data-testid={`surface-${group}`}>
              <h3 className="card__title">{group}</h3>
              <ul className="plain">{list.map((s) => <li key={s.id}><strong>{s.name.replace(/^[^:]+: /, "")}</strong>. {s.does}</li>)}</ul>
            </section>
          ))}
        </div>
      </Card>
    </div>
  );
}
