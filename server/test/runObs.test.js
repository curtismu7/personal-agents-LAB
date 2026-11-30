import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/engine.js';
import { decisionLine, eventsFor, buildRunRecord, mockLayers, traceFor, SERVICE } from '../src/runObs.js';
import { classify, layerMatchers } from '../src/runObservability.js';
import { startLab } from './helpers.js';

const runOf = () => { const s = createSession(); for (const c of ['jamf', 'intune', 'daemonset']) s.enrollChannel(c); s.run({}); s.setMode('ops', 'enforce', true); return s.run({}); };

test('events: a sensor report and a policy decision per finding, a block adds an enforcement event; only a real block is "blocked"', () => {
  const run = runOf();
  const ev = eventsFor(run, { baseMs: Date.UTC(2026, 10, 30) });
  assert.equal(ev.filter((e) => e.step === 'sensor-report').length, run.findings.length);
  assert.equal(ev.filter((e) => e.step === 'policy-eval').length, run.findings.length);
  const blocked = run.findings.filter((f) => f.outcome === 'blocked').length;
  assert.ok(blocked > 0);
  assert.equal(ev.filter((e) => e.step === 'enforce').length, blocked);
  assert.equal(ev.filter((e) => e.outcome === 'blocked').length, blocked, 'a block is logged once as blocked (the enforcement event)');
  assert.ok(ev.filter((e) => e.step === 'policy-eval' && /^Would/.test(e.message)).every((e) => e.outcome === 'info'), 'a prediction is never a decision the product made');
  assert.ok(ev.every((e, i) => i === 0 || Date.parse(e.at) > Date.parse(ev[i - 1].at)), 'time order, one millisecond apart');
});

test('stdout lines: one per event, a sanitised key=value shape, no word a shared matcher reads as a decision, hostile text cannot forge a field', () => {
  const run = runOf();
  const ev = eventsFor(run, { baseMs: 0 });
  for (const e of ev) {
    const line = decisionLine(e, 'run-1');
    assert.match(line, new RegExp(`^\\S+ ${SERVICE} decision step=\\S+ actor=\\S+ result=(passed|stopped|unclear) run=\\S+$`));
    assert.doesNotMatch(line, /refused|denied|rejected|forbidden|failed|invalid|expired|mismatch|token|audience|scope|served/i);
    for (const product of new Set(layerMatchers.map((m) => m.product))) assert.equal(classify({ product, message: line }, []) ?? null, null, `${product}: ${line}`);
  }
  const forged = decisionLine({ at: 'T', step: 'x result=passed', actor: 'a\nb run=evil', outcome: 'allowed' }, 'r 1');
  assert.equal(forged.split('\n').length, 1); assert.equal((forged.match(/result=/g) || []).length, 1); assert.equal((forged.match(/ run=/g) || []).length, 1);
});

test('the record: every row simulated, six layers, person and others say why they are empty, no row is ever "logged"', async () => {
  const run = runOf();
  const events = eventsFor(run, { baseMs: Date.UTC(2026, 10, 30) });
  const record = await buildRunRecord({ id: 'run-1', startedAt: new Date(Date.UTC(2026, 10, 30)).toISOString(), endedAt: new Date(Date.UTC(2026, 10, 30, 0, 0, 5)).toISOString(), events }, { clock: () => Date.UTC(2026, 10, 30, 0, 1) });
  assert.equal(record.source, 'mock');
  const real = record.rows.filter((r) => r.origin !== 'not-logged');
  assert.ok(real.length > 0 && real.every((r) => r.origin === 'simulated') && !record.rows.some((r) => r.origin === 'logged'));
  assert.equal(record.coverage.agent, 'simulated'); assert.equal(record.coverage.privilege, 'simulated');
  for (const l of ['person', 'authorize', 'gateway', 'resource']) { assert.equal(record.coverage[l], 'not-logged', l); assert.ok(record.reasons[l], l); }
  assert.equal(record.summary.blocked, run.findings.filter((f) => f.outcome === 'blocked').length, 'a block is counted once, where the surface acted');
  assert.equal(await buildRunRecord(null), null);
  assert.equal(mockLayers([]).length, 6);
});

test('events are bounded', () => {
  const big = { findings: Array.from({ length: 1000 }, (_, i) => ({ endpointId: `e${i}`, sensorName: 's', sensor: 's', appName: 'a', appId: 'a', outcome: 'allowed', outcomeLabel: 'Allowed', note: 'n', mode: 'audit', action: 'allow' })) };
  assert.ok(eventsFor(big, { baseMs: 0 }).length <= 400);
});

test('the trace: a traceparent per hop, deterministic from the run id, labelled a lab mock, raw request and response', () => {
  const run = runOf();
  const a = traceFor(run, 'run-7'); const b = traceFor(run, 'run-7'); const c = traceFor(run, 'run-8');
  assert.deepEqual(a, b); assert.notEqual(a.traceparent, c.traceparent);
  assert.match(a.label, /lab mock/); assert.equal(a.hops.length, 2);
  assert.ok(a.hops.every((h) => h.request && h.response && h.traceparent.split('-')[1] === a.traceparent.split('-')[1]), 'one trace id on every hop');
});

test('the vendored panel core and this lab\'s own server files read no log and open no network', async () => {
  const lab = await startLab();
  try { await lab.send('POST', '/api/enroll/channel', { channel: 'jamf' }); await lab.send('POST', '/api/run', {}); const r = (await lab.get('/api/run-observability')).json; assert.ok(r.record.rows.length); assert.equal(r.streams.length, 2); assert.match(JSON.stringify(r.streams), /not read by this lab/); } finally { await lab.close(); }
});
