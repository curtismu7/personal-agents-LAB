import { useCallback, useEffect, useRef, useState } from "react";
import { getFindings, getFleet, getInfo, getObservability, getStories, postReset, postRun, postScenario, setMode } from "../api";

const say = (r, what) => r.body?.message || `${what} failed (HTTP ${r.status})`;
// Story's host listens for these: one viewer action announces one run (never a setup write).
export const RUN_START = "pal:run-start";
export const RUN_END = "pal:run-end";
export const announce = (type, detail) => { try { window.dispatchEvent(new CustomEvent(type, { detail })); } catch { /* no window */ } };

/**
 * The lab's one data hook. It holds the info (source, realAvailable, the catalog), the stories and talk track for the picked vertical, the fleet (devices,
 * groups, links), the findings and the last run (so a visitor can leave a page and come back) with the record the run left behind. `switchMode` is the rule 19
 * toggle: POST /api/mode with exactly { source }, then every piece of data is loaded again. `epoch` goes up on a switch, a Reset or a new vertical so a page starts over.
 * `act` runs one write: a refusal becomes `notice` (named code and message, shown by the page), a success reloads the fleet and the findings.
 *
 * The first story load sends NO vertical: the server answers with the configured customer vertical and cast, and the page adopts it. (A default
 * parameter would turn "nothing picked yet" into a vertical and hide customer.config.)
 */
export default function useLab() {
  const [vertical, setVerticalState] = useState(null); // null until the server has said which vertical is configured
  const [info, setInfo] = useState(null);
  const [story, setStory] = useState(null);
  const [fleet, setFleet] = useState(null);
  const [found, setFound] = useState(null);
  const [error, setError] = useState(null);
  const [modeError, setModeError] = useState(null);
  const [notice, setNotice] = useState(null);     // { code, message, tone } from the last write, or null
  const [last, setLast] = useState(null);         // { kind: "live" | "scenario", ...response } or null before any run
  const [obs, setObs] = useState(null);           // the run-observability answer for the last run
  const [busy, setBusy] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const seq = useRef(0);
  const gen = useRef(0);       // goes up whenever the page starts over (Reset, a new vertical, a mode switch, a forgotten workspace): an older run that answers late is dropped
  const adopted = useRef(-1);  // the generation the forgotten-workspace restart created: the run that triggered it keeps its answer
  const verticalRef = useRef(null);
  verticalRef.current = vertical;
  // A run is stale when the page started over after it was sent, except when the only restart was the forgotten-workspace one its own request caused.
  const stale = (g) => g !== gen.current && !(g + 1 === gen.current && adopted.current === gen.current);

  const load = useCallback(async (v) => {
    const mine = ++seq.current; // a late answer for a vertical or a mode the visitor has left is dropped
    const [i, s, f, fi] = await Promise.all([getInfo(), getStories(v || undefined), getFleet(v || undefined), getFindings(v || undefined)]);
    if (mine !== seq.current) return;
    const bad = [i, s, f, fi].find((r) => !r.ok);
    if (bad) { setError(say(bad, "Loading the lab")); return; }
    setError(null); setInfo(i.body); setStory(s.body); setFleet(f.body); setFound(fi.body);
    setVerticalState(s.body.vertical);
  }, []);
  const refreshData = useCallback(async () => {
    const v = verticalRef.current || undefined;
    const [f, fi] = await Promise.all([getFleet(v), getFindings(v)]);
    if (f.ok) setFleet(f.body);
    if (fi.ok) setFound(fi.body);
  }, []);
  const refreshObs = useCallback(async () => {
    const r = await getObservability();
    setObs(r.ok ? r.body : { record: { error: r.body?.error || "run_observability_failed", message: r.body?.message || `HTTP ${r.status}` }, streams: [] });
  }, []);

  useEffect(() => { load(undefined); }, [load]);
  const setVertical = useCallback((v) => { gen.current += 1; setNotice(null); setVerticalState(v); setEpoch((n) => n + 1); load(v); }, [load]);

  // Rule 19: the server decides. A 409 (Real not available) is shown as the server worded it; nothing else changes.
  const switchMode = useCallback(async (source) => {
    if (source === info?.source) return { ok: true }; // pressing the mode that is already active changes nothing: no request, no reload, the last run stays
    const r = await setMode(source);
    if (!r.ok) { setModeError(r.body?.message || `The mode did not change (HTTP ${r.status})`); return { ok: false, message: r.body?.message }; }
    gen.current += 1;
    setModeError(null); setNotice(null); setLast(null); setObs(null); setEpoch((n) => n + 1);
    await load(verticalRef.current);
    return { ok: true };
  }, [load, info]);

  // One write. A refusal is data: the notice names the code. A late answer from before a Reset, a vertical change or a mode switch is dropped.
  const act = useCallback(async (fn) => {
    const g = gen.current;
    const r = await fn();
    if (stale(g)) return { ok: true, dropped: true };
    if (!r.ok) { setNotice({ code: r.body?.error || "error", message: say(r, "The request"), tone: "error" }); return r; }
    setNotice(null);
    await refreshData();
    return r;
  }, [refreshData]); // eslint-disable-line react-hooks/exhaustive-deps

  // A run is data, an empty answer included. Only a transport or validation failure (4xx/5xx on the request itself) is returned as { ok: false }.
  const runLive = useCallback(async (scopeId) => {
    setBusy(true);
    const g = gen.current;
    announce(RUN_START, { kind: "live" });
    let ok = false;
    try {
      const r = await postRun(scopeId, verticalRef.current || undefined);
      if (stale(g)) return { ok: true, dropped: true };
      if (!r.ok) { setNotice({ code: r.body?.error || "error", message: say(r, "The run"), tone: "error" }); return { ok: false, status: r.status, code: r.body?.error }; }
      setNotice(null);
      await Promise.all([refreshData(), refreshObs()]);
      if (stale(g)) return { ok: true, dropped: true };
      setLast({ kind: "live", ...r.body }); // after the data it describes is in, so the headline never runs ahead of the cards
      ok = true;
      return { ok: true, empty: r.body.empty === true };
    } finally { setBusy(false); announce(RUN_END, { ok }); }
  }, [refreshData, refreshObs]); // eslint-disable-line react-hooks/exhaustive-deps

  const runScenario = useCallback(async (id) => {
    setBusy(true);
    const g = gen.current;
    announce(RUN_START, { kind: "scenario", id });
    let ok = false;
    try {
      const r = await postScenario(id, verticalRef.current || undefined);
      if (stale(g)) return { ok: true, dropped: true };
      if (!r.ok) { setNotice({ code: r.body?.error || "error", message: say(r, "The scenario"), tone: "error" }); return { ok: false, status: r.status, code: r.body?.error }; }
      setNotice(null);
      setLast({ kind: "scenario", scenarioId: id, ...r.body });
      await refreshObs();
      ok = true;
      return { ok: true };
    } finally { setBusy(false); announce(RUN_END, { ok }); }
  }, [refreshObs]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = useCallback(async () => {
    gen.current += 1;
    const r = await postReset();
    setNotice(null); setLast(null); setObs(null); setEpoch((n) => n + 1);
    await load(verticalRef.current);
    announce("pal:reset", {});
    return r.ok;
  }, [load]);

  // The server forgot this tab's workspace and built a fresh one: show defaults again (the page says why).
  const workspaceForgotten = useCallback(() => { gen.current += 1; adopted.current = gen.current; setNotice(null); setLast(null); setObs(null); setEpoch((n) => n + 1); load(verticalRef.current); }, [load]);

  return { workspaceForgotten, vertical, setVertical, info, story, fleet, found, source: info?.source || null, error, modeError, notice, setNotice, last, obs, busy, epoch, reload: () => load(verticalRef.current), switchMode, act, runLive, runScenario, reset };
}
