import { useEffect, useRef, useState } from "react";
import { Card, Chip, HOT, Json, Notice } from "../components/Bits.jsx";
import { getScenarios } from "../api";
import { RunObservability } from "./RunPanel.jsx";
import { visible } from "../safeText";

// "#scenarios/<id>" runs that scenario when the page is opened that way (a deliberate navigation: a mount or a changed hash, never a remount of the same hash).
const hashScenario = () => { const [page, id] = window.location.hash.replace("#", "").split("/"); return page === "scenarios" && id ? id : null; };

const stepLabel = (st) => (st ? [st.do, st.channel, st.device, st.scope, st.mode, st.optIn ? "with opt-in" : "", st.app, st.action, st.name, st.ms ? `${Math.round(st.ms / 60000)} min` : ""].filter(Boolean).join(" ") : "step");

export default function ScenariosPage({ lab }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState(null);
  const ran = useRef(null);
  useEffect(() => { let live = true; getScenarios().then((r) => { if (!live) return; if (r.ok) setList(r.body.scenarios); else setErr(r.body?.message || `HTTP ${r.status}`); }); return () => { live = false; }; }, []);
  useEffect(() => {
    const go = () => { const id = hashScenario(); if (id && list && ran.current !== window.location.hash) { ran.current = window.location.hash; lab.runScenario(id); } };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = lab.last?.kind === "scenario" ? lab.last : null;
  const def = res ? list?.find((x) => x.id === res.scenarioId) : null;
  if (err) return <Notice notice={{ code: "scenarios_unavailable", message: err }} />;
  if (!list) return <p className="muted" role="status">Loading...</p>;
  return (
    <div className="stack" data-testid="scenarios-page">
      <Notice notice={lab.notice} onDismiss={() => lab.setNotice(null)} />
      <p className="muted">Each scenario runs on its own copy of the fleet, so it never touches the page you have set up. Every expected number was counted by hand from the fleet data; the page shows whether the run matched it.</p>
      <div className="card-grid card-grid--wide" data-testid="scenario-grid">
        {list.map((sc) => (
          <section key={sc.id} className="card" data-testid={`scenario-${sc.id}`}>
            <h2 className="card__title">{sc.title}</h2>
            <p className="muted">{sc.story}</p>
            <div className="toggles">
              <button type="button" className={sc.id === list[0].id ? "primary" : undefined} data-testid={`run-scenario-${sc.id}`} disabled={lab.busy} onClick={() => lab.runScenario(sc.id)}>Run this scenario</button>
              {res?.scenarioId === sc.id && <Chip state={res.ok ? "ok" : "bad"} testId={`scenario-result-${sc.id}`}>{res.ok ? `All ${res.checks.length} expected results hold` : "An expected result failed"}</Chip>}
            </div>
          </section>
        ))}
      </div>
      {res && (
        <Card kicker="Result" title={res.title} testId="scenario-result">
          <p>{res.story}</p>
          <h3 className="panel__sub">Steps</h3>
          <ol className="run" data-testid="scenario-steps">
            {res.result.steps.map((st, i) => (
              <li key={i} className="run__step" data-met={st.ok ? "true" : "false"} data-testid={`scenario-step-${i}`}>
                <p className="run__say"><strong>{i + 1}.</strong> {visible(stepLabel(def?.steps[i]))} {st.ok ? <Chip state="ok">Done</Chip> : <Chip state="warn" wrap>Refused: {st.error}</Chip>}</p>
                {!st.ok && <p className="muted">{visible(st.message)}</p>}
              </li>
            ))}
          </ol>
          <h3 className="panel__sub">Expected results</h3>
          <table className="tbl" data-testid="scenario-checks">
            <caption className="sr-only">Hand-written expected results</caption>
            <thead><tr><th>Path</th><th>Expected</th><th>Got</th><th>Result</th></tr></thead>
            <tbody>
              {res.checks.map((c) => <tr key={c.path} data-pass={c.pass}><td className="mono">{visible(c.path)}</td><td>{visible(String(c.wanted))}</td><td>{visible(String(c.actual))}</td><td><Chip state={c.pass ? "ok" : "bad"}>{c.pass ? "Pass" : "Fail"}</Chip></td></tr>)}
            </tbody>
          </table>
          {res.trace && <><h3 className="panel__sub">Trace of the last run in it</h3><Json value={res.trace} label="Scenario trace" hot={HOT} testId="scenario-trace" /></>}
        </Card>
      )}
      <RunObservability lab={lab} />
    </div>
  );
}
