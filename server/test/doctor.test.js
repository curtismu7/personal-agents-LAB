import test from 'node:test';
import assert from 'node:assert/strict';
import { runChecks } from '../src/checks.js';
import { allPassed } from '../src/doctor.js';
import { SCENARIOS } from '../src/scenarios.js';
import { BANNER, UNVERIFIED } from '../src/banner.js';

test('every doctor check passes, and every scenario has its own check', () => {
  const checks = runChecks({});
  assert.equal(allPassed(checks), true, JSON.stringify(checks.filter((c) => c.level === 'fail')));
  for (const sc of SCENARIOS) assert.equal(checks.find((c) => c.id === `scenario:${sc.id}`)?.level, 'pass', sc.id);
  for (const id of ['node', 'banner', 'bind', 'diagram-pin', 'fleet', 'refusals', 'stories', 'diagram']) assert.ok(checks.find((c) => c.id === id), id);
});

test('doctor fails on a reserved port', () => {
  assert.equal(runChecks({ PORT: '8080' }).find((c) => c.id === 'bind').level, 'fail');
});

test('the banner says what is simulated, that there is no Endpoint Controller, and that the rest is unverified', () => {
  assert.match(BANNER, /SIMULATED/);
  assert.match(BANNER, /2026-11-23 release deck/);
  assert.match(BANNER, /UNVERIFIED/);
  assert.match(BANNER, /no Endpoint Controller/);
});

test('the UNVERIFIED list names the enforce gates, what cannot be enforced, the onboarding links and what off does', () => {
  const text = UNVERIFIED.join('\n');
  for (const re of [/Enforce gates/, /cannot be enforced/, /Onboarding links/, /Off:/, /starter policy/]) assert.match(text, re);
});
