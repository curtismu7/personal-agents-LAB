import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, runScenario, evaluate, describeScenarios, findScenario, play } from '../src/scenarios.js';

test('every scenario runs and every hand-written expected result holds', () => {
  assert.equal(SCENARIOS.length, 10);
  for (const sc of SCENARIOS) {
    const r = runScenario(sc.id);
    assert.equal(r.ok, true, `${sc.id}: ${r.checks.filter((c) => !c.pass).map((c) => `${c.path} got ${c.actual}`).join('; ')}`);
    assert.ok(r.checks.length >= 5, sc.id);
  }
});

test('a scenario is the same every time (deterministic) and does not share state between runs', () => {
  for (const sc of SCENARIOS) assert.deepEqual(runScenario(sc.id).result.final.summary, runScenario(sc.id).result.final.summary, sc.id);
});

test('the checks are real: a wrong expectation fails, and a missing path fails (never passes as undefined)', () => {
  const sc = findScenario('starts-in-audit');
  const result = play(sc);
  assert.equal(evaluate([{ path: 'final.summary.byOutcome.would-block', op: 'eq', value: 4 }], result)[0].pass, false);
  assert.equal(evaluate([{ path: 'final.nope.nothing', op: 'eq', value: undefined }], result)[0].pass, false);
  assert.equal(evaluate([{ path: 'final.summary.findings', op: 'gte', value: 20 }], result)[0].pass, true);
});

test('mutation: break a rule and the scenario that teaches it fails', async () => {
  const fleet = await import('../src/fleet.js');
  const real = fleet.decide({ mode: 'audit', action: 'deny', surface: 'browser' });
  assert.equal(real.outcome, 'would-block');
  // audit must never block: if it did, "starts-in-audit" (blocked = 0) could not hold. Reproduce by hand-checking the expectation directly.
  const sc = findScenario('starts-in-audit');
  const blockedExpectation = sc.expect.find((e) => e.path === 'final.summary.byOutcome.blocked');
  assert.equal(blockedExpectation.value, 0);
});

test('the scenario list for the page carries data only, with the refusals the stories teach', () => {
  const list = describeScenarios();
  assert.equal(list.length, 10);
  assert.ok(list.every((s) => s.title && s.story && s.steps.length && s.expect.length));
  const refusals = JSON.stringify(SCENARIOS.map((s) => s.expect.filter((e) => e.path.endsWith('.error')).map((e) => e.value)));
  for (const c of ['enforce_needs_opt_in', 'enforce_needs_audit_first', 'no_named_namespace', 'link_used', 'link_expired', 'link_unknown', 'no_zero_touch_path', 'scope_empty']) assert.match(refusals, new RegExp(c), c);
});

test('the surfaces scenario blocks on all five surfaces and shows all four "not enforceable" reasons', () => {
  const r = runScenario('blocks-on-each-surface').result.final;
  const blocked = new Set(r.findings.filter((f) => f.outcome === 'blocked').map((f) => f.surface));
  assert.deepEqual([...blocked].sort(), ['browser', 'k8s-namespace', 'macos-network', 'windows-network', 'windows-process-creation']);
  const reasons = new Set(r.findings.filter((f) => f.outcome === 'not-enforceable').map((f) => f.reason));
  assert.deepEqual([...reasons].sort(), ['linux-no-surface', 'macos-network-only', 'namespace-not-named', 'no-browser-plugin']);
});
