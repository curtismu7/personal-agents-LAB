// Rule 27: this lab's side of the shared run-observability panel. Pure functions around the vendored collector (runObservability.js, never edited
// here): the events one run leaves behind, the one stdout line each decision writes, and the record builder. Rule 14: the run's trace (a W3C
// traceparent per hop, with the raw request and response of each hop).
//
// Mock only: every row is `simulated` and is an event this lab's own mock computed on this run (nothing is invented; a layer the mock never
// touched says so). The lab reads no logs, so only the collector core is vendored (no readers file). Time = when the lab computed it: the run's
// wall-clock start plus one millisecond per event, so the rows and the stdout lines carry the same instants.
import { createHash } from 'node:crypto';
import { BOUNDS } from './bounds.js';
import { createRunObservability, LAYERS } from './runObservability.js';

export const SERVICE = 'personal-agents-lab';
export const MAX_RUNS = BOUNDS.maxRunsKept;
const ID = /[^A-Za-z0-9._:/@-]/g;
const idText = (v) => String(v == null || v === '' ? '-' : v).replace(ID, '_').slice(0, 64);

// One timestamped line per decision: actor and outcome, never a name a person typed. Words a shared matcher reads as a decision are avoided on
// purpose (the result is passed / stopped / unclear, the step is a short id).
const RESULT = { allowed: 'passed', refused: 'stopped', blocked: 'stopped', info: 'unclear' };
export const decisionLine = (e, runId) => `${e.at} ${SERVICE} decision step=${idText(e.step)} actor=${idText(e.actor)} result=${RESULT[e.outcome] || 'unclear'} run=${idText(runId)}`;

const iso = (ms) => new Date(ms).toISOString();
const OUTCOME_FOR = { allowed: 'allowed' }; // every other policy result is information, not a decision the product made; a block is logged once, by the surface that acted (Agent layer)

// run: the engine's run result (not empty). baseMs: wall-clock ms at the start of the run.
export function eventsFor(run, { baseMs }) {
  const ev = [];
  let i = 0;
  const push = (e) => { if (ev.length < BOUNDS.maxEvents) { ev.push({ ...e, at: iso(baseMs + i) }); i += 1; } };
  for (const f of run.findings) {
    push({ layer: 'agent', step: 'sensor-report', actor: f.endpointId, outcome: 'info', message: `The ${f.sensorName} sensor on ${f.endpointId} reported ${f.appName}.`, detail: { sensor: f.sensor, app: f.appId, ...(f.namespace ? { namespace: f.namespace } : {}) } });
    push({ layer: 'privilege', step: 'policy-eval', actor: f.endpointId, outcome: OUTCOME_FOR[f.outcome] === 'allowed' ? 'allowed' : 'info', message: `${f.outcomeLabel}: ${f.note}`, detail: { mode: f.mode, action: f.action, outcome: f.outcome, ...(f.surface ? { surface: f.surface } : {}), ...(f.reason ? { reason: f.reason } : {}) } });
    if (f.outcome === 'blocked') push({ layer: 'agent', step: 'enforce', actor: f.endpointId, outcome: 'blocked', message: `The ${f.surfaceName} surface blocked ${f.appName} on ${f.endpointId}.`, detail: { surface: f.surface, app: f.appId } });
  }
  return ev;
}

const WHY = {
  person: 'This lab has no signed-in person: it shows endpoints and policy, not a user session.',
  authorize: 'This lab has no separate authorization service: the policy decision is shown under Privilege.',
  gateway: 'This lab has no agent gateway hop.',
  resource: 'This lab has no resource or MCP server on the path of a run.',
  agent: 'No endpoint was enrolled, so no sensor reported.', privilege: 'No finding was evaluated.',
};
const PRODUCT = { agent: 'lab mock Endpoint Controller and Node Sensor', privilege: 'lab mock policy service' };

export function mockLayers(events) {
  return LAYERS.map((layer) => ({
    layer, products: [], reason: WHY[layer],
    simulated: events.filter((e) => e.layer === layer).map((e) => ({ at: e.at, product: PRODUCT[layer], outcome: e.outcome, message: e.message, detail: e.detail })),
  }));
}

// run: { id, startedAt (ISO), endedAt (ISO), events }.
export async function buildRunRecord(run, { clock = Date.now } = {}) {
  if (!run) return null;
  return createRunObservability({ clock }).collectRun({ runId: run.id, startedAt: run.startedAt, endedAt: run.endedAt, source: 'mock', layers: mockLayers(run.events) });
}

// The span of a set of events, for the run's window.
export const spanMs = (events, baseMs) => events.reduce((m, e) => Math.max(m, Date.parse(e.at) - baseMs), 0);

// Where a run leaves logs and where they could stream (rule 27: the README says the same). The lab reads no log and claims no product logged anything.
export const STREAMS = Object.freeze([
  { product: 'This lab (stdout)', lives: 'one line per decision on the lab\'s standard output (docker logs)', streams: 'a collector could ship it to a log index; this lab does not' },
  { product: 'The Endpoint Controller and the policy service', lives: 'not read by this lab (there is no Real mode: it needs the owner\'s Endpoint Controller)', streams: 'whether and where the product logs a sensor report or a block is UNVERIFIED' },
]);

// Rule 14: a W3C traceparent per hop, derived from the run id (deterministic: a lab mock, not a real trace). Raw request and response per hop.
const hex = (s, n) => createHash('sha256').update(s).digest('hex').slice(0, n);
export function traceFor(run, runId) {
  const traceId = hex(`trace|${SERVICE}|${runId}`, 32);
  const span = (name) => hex(`span|${runId}|${name}`, 16);
  const tp = (name) => `00-${traceId}-${span(name)}-01`;
  const policies = [...new Set(run.findings.map((f) => `${f.scopeId}:${f.mode}`))].sort();
  return {
    label: 'a lab mock trace: the ids are derived from the run id, nothing was sent anywhere',
    traceparent: tp('run'),
    hops: [
      { step: 1, title: 'Sensors report to the findings service', traceparent: tp('report'), request: { from: 'lab mock Endpoint Controller and Node Sensor', endpoints: run.endpoints, sensors: Object.keys(run.summary.bySensor) }, response: { newFindings: run.newFindings, newArtifacts: run.newArtifacts, findings: run.summary.findings, artifacts: run.summary.artifacts } },
      { step: 2, title: 'The policy service evaluates each finding', traceparent: tp('evaluate'), request: { groups: policies }, response: { byOutcome: run.summary.byOutcome, bySurface: run.summary.bySurface } },
    ],
  };
}
