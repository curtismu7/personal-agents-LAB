import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/engine.js';
import { SENSOR_IDS, decide, surfaceFor, FLEET } from '../src/fleet.js';
import { BOUNDS } from '../src/bounds.js';
import { castFor } from '../src/cast.js';

const code = (fn) => { try { fn(); } catch (e) { return e.code ?? e.name; } return null; };
const enrolledAll = () => { const s = createSession(); for (const c of ['jamf', 'intune', 'daemonset']) s.enrollChannel(c); s.register(s.issueLink('dev-box-01').token); return s; };

test('decide: off evaluates nothing; audit predicts and never blocks; enforce acts; not enforceable keeps its reason in both modes', () => {
  assert.equal(decide({ mode: 'off', action: 'deny', surface: 'browser' }).outcome, 'not-evaluated');
  assert.equal(decide({ mode: 'audit', action: 'deny', surface: 'browser' }).outcome, 'would-block');
  assert.equal(decide({ mode: 'enforce', action: 'deny', surface: 'browser' }).outcome, 'blocked');
  assert.equal(decide({ mode: 'audit', action: 'warn', surface: 'browser' }).outcome, 'would-warn');
  assert.equal(decide({ mode: 'enforce', action: 'warn', surface: 'macos-network' }).outcome, 'warned');
  for (const mode of ['audit', 'enforce']) { const w = decide({ mode, action: 'warn', surface: null, reason: 'no-browser-plugin' }); assert.equal(w.outcome, 'not-enforceable', 'a warning needs a surface to be delivered through'); assert.equal(w.reason, 'no-browser-plugin'); }
  assert.equal(decide({ mode: 'enforce', action: 'monitor' }).outcome, 'recorded');
  assert.equal(decide({ mode: 'enforce', action: 'allow' }).outcome, 'allowed');
  for (const mode of ['audit', 'enforce']) { const d = decide({ mode, action: 'deny', surface: null, reason: 'linux-no-surface' }); assert.equal(d.outcome, 'not-enforceable'); assert.equal(d.reason, 'linux-no-surface'); }
});

test('surfaceFor: the four surfaces and what each cannot reach', () => {
  const win = { os: 'windows', kind: 'workstation', browserPlugin: true }; const mac = { os: 'macos', kind: 'workstation', browserPlugin: true }; const lin = { os: 'linux', kind: 'workstation', browserPlugin: true };
  assert.equal(surfaceFor({ channel: 'process' }, win).surface, 'windows-process-creation');
  assert.equal(surfaceFor({ channel: 'network' }, win).surface, 'windows-network');
  assert.equal(surfaceFor({ channel: 'network' }, mac).surface, 'macos-network');
  assert.equal(surfaceFor({ channel: 'process' }, mac).reason, 'macos-network-only');
  assert.equal(surfaceFor({ channel: 'network' }, lin).reason, 'linux-no-surface');
  assert.equal(surfaceFor({ channel: 'browser' }, mac).surface, 'browser');
  assert.equal(surfaceFor({ channel: 'browser' }, { ...mac, browserPlugin: false }).reason, 'no-browser-plugin');
  const node = { os: 'linux', kind: 'k8s-node' };
  assert.equal(surfaceFor({ channel: 'k8s', namespace: 'a' }, node, ['a']).surface, 'k8s-namespace');
  assert.equal(surfaceFor({ channel: 'k8s', namespace: 'b' }, node, ['a']).reason, 'namespace-not-named');
});

test('the fleet data: twelve invented devices, six sensors all present, every host .example', () => {
  assert.equal(FLEET.endpoints.length, 12);
  assert.ok(FLEET.endpoints.every((e) => /\.example$/.test(e.host.replace(/\{\{\w+\}\}/g, 'x'))));
  const s = enrolledAll();
  const r = s.run({});
  for (const id of SENSOR_IDS) assert.ok(r.summary.bySensor[id] >= 1, id);
});

test('a run is idempotent: the second finds nothing new and the findings do not double', () => {
  const s = enrolledAll();
  const a = s.run({}); const b = s.run({});
  assert.equal(a.newFindings, 20); assert.equal(b.newFindings, 0); assert.equal(b.findings.length, 20);
  assert.equal(b.newArtifacts, 0);
});

test('an empty fleet answers empty with a reason, lists nothing and does not count as an audit run', () => {
  const s = createSession();
  const r = s.run({});
  assert.equal(r.empty, true); assert.deepEqual(r.findings, []); assert.match(r.reason, /No endpoint is enrolled/);
  assert.equal(s.scope('ops').auditRuns, 0);
  assert.equal(code(() => s.run({ scopeId: 'nope' })), 'unknown_scope');
});

test('enforce gates, in order: opt-in, then something enrolled, then an audit run, then a named namespace for a cluster', () => {
  const s = createSession();
  assert.equal(code(() => s.setMode('ops', 'enforce')), 'enforce_needs_opt_in');
  assert.equal(code(() => s.setMode('ops', 'enforce', false)), 'enforce_needs_opt_in');
  assert.equal(code(() => s.setMode('ops', 'enforce', true)), 'scope_empty');
  s.enrollChannel('intune');
  assert.equal(code(() => s.setMode('ops', 'enforce', true)), 'enforce_needs_audit_first');
  s.run({});
  assert.deepEqual(s.setMode('ops', 'enforce', true), { scopeId: 'ops', mode: 'enforce', changed: true, optedIn: true });
  assert.equal(s.setMode('ops', 'enforce', true).changed, false, 'asking twice is idempotent');
  s.enrollChannel('daemonset'); s.run({});
  assert.equal(code(() => s.setMode('cluster', 'enforce', true)), 'no_named_namespace');
  s.setNamespace('cluster', 'ml-sandbox', true);
  assert.equal(s.setMode('cluster', 'enforce', true).changed, true);
  assert.equal(s.setMode('ops', 'audit').optedIn, false, 'leaving enforce drops the opt-in');
});

test('an audit run in group X does not unlock enforce for group Y; a run limited to one group counts for that group only', () => {
  const s = enrolledAll();
  s.run({ scopeId: 'crew' });
  assert.equal(s.setMode('crew', 'enforce', true).changed, true);
  assert.equal(code(() => s.setMode('fin', 'enforce', true)), 'enforce_needs_audit_first');
});

test('an Off run does not count as an audit run: enforce stays locked until a run happens while the group is in audit', () => {
  const s = createSession(); s.enrollChannel('intune');
  s.setMode('ops', 'off'); s.run({});
  assert.equal(s.scope('ops').auditRuns, 0);
  s.setMode('ops', 'audit');
  assert.equal(code(() => s.setMode('ops', 'enforce', true)), 'enforce_needs_audit_first');
  s.run({});
  assert.equal(s.setMode('ops', 'enforce', true).changed, true);
});

test('validation: modes, actions, apps, namespaces, groups and devices', () => {
  const s = createSession();
  assert.equal(code(() => s.setMode('ops', 'loud')), 'bad_mode');
  assert.equal(code(() => s.setMode('ops', 'audit', 'yes')), 'invalid_request');
  assert.equal(code(() => s.setMode('nope', 'audit')), 'unknown_scope');
  assert.equal(code(() => s.setMode('__proto__', 'audit')), 'unknown_scope');
  assert.equal(code(() => s.setRule('ops', 'lumen-chat', 'obliterate')), 'bad_action');
  assert.equal(code(() => s.setRule('ops', 'nope', 'deny')), 'unknown_app');
  assert.equal(code(() => s.setRule('ops', '__proto__', 'deny')), 'unknown_app');
  assert.equal(s.setRule('ops', 'lumen-chat', 'deny').changed, true); assert.equal(s.setRule('ops', 'lumen-chat', 'deny').changed, false);
  assert.equal(code(() => s.setNamespace('ops', 'a', true)), 'bad_namespace');
  assert.equal(code(() => s.setNamespace('cluster', 'Bad_Name', true)), 'bad_namespace');
  assert.equal(code(() => s.setNamespace('cluster', 'ok', 'yes')), 'invalid_request');
  for (let i = 0; i < BOUNDS.maxNamespaces - 3; i += 1) s.setNamespace('cluster', `ns-${i}`, true);
  assert.equal(code(() => s.setNamespace('cluster', 'one-too-many', true)), 'limit_reached');
  assert.equal(s.setNamespace('cluster', 'ns-0', false).changed, true, 'an existing namespace can still be changed at the cap');
});

test('names: HTML-looking text is kept as text, control and bidi characters and overlong or empty names are refused, caps hold', () => {
  const s = createSession();
  const id = s.addDevice({ name: '<img src=x onerror=alert(1)>', os: 'windows', kind: 'workstation' });
  assert.equal(s.endpoint(id).name, '<img src=x onerror=alert(1)>');
  assert.match(s.endpoint(id).host, /^[a-z0-9.-]+\.lab\.example$/, 'the host is made from a safe slug');
  assert.equal(s.endpoint(s.addDevice({ name: '{{castBrand}}', os: 'macos', kind: 'workstation' }), castFor('airlines')).name, '{{castBrand}}', 'a user name is never a template');
  for (const bad of ['', '   ', 'x'.repeat(61), 'a\u0007b', 'a‮b', 'a​b', 'line\nbreak', 5, null, {}]) assert.equal(code(() => s.addDevice({ name: bad, os: 'windows', kind: 'workstation' })), 'bad_name', JSON.stringify(bad));
  assert.equal(s.addDevice({ name: 'é'.repeat(60), os: 'windows', kind: 'workstation' }) !== null, true, '60 characters, counted as characters');
  assert.equal(code(() => s.addDevice({ name: 'x', os: 'beos', kind: 'workstation' })), 'invalid_request');
  assert.equal(code(() => s.addDevice({ name: 'x', os: 'windows', kind: 'k8s-node' })), 'invalid_request');
  assert.equal(code(() => s.addDevice({ name: 'x', os: 'linux', kind: 'k8s-node', scopeId: 'ops' })), 'scope_kind_mismatch');
  while (s.view().counts.devices < BOUNDS.maxDevices) s.addDevice({ name: 'd', os: 'windows', kind: 'workstation' });
  assert.equal(code(() => s.addDevice({ name: 'd', os: 'windows', kind: 'workstation' })), 'limit_reached');
  const t = createSession();
  while (t.view().scopes.length < BOUNDS.maxScopes) t.createScope('g');
  assert.equal(code(() => t.createScope('g')), 'limit_reached');
});

test('a new group starts in audit with the starter policy and a user-made device lands in it when moved', () => {
  const s = createSession();
  const gid = s.createScope('Night shift');
  const g = s.scope(gid);
  assert.equal(g.mode, 'audit'); assert.equal(g.seeded, false);
  assert.equal(g.rules.find((r) => r.appId === 'taskpilot').action, 'deny');
  const id = s.addDevice({ name: 'Night laptop', os: 'windows', kind: 'workstation', scopeId: gid });
  assert.equal(s.endpoint(id).scopeId, gid);
  assert.equal(s.moveEndpoint(id, 'ops').changed, true); assert.equal(s.moveEndpoint(id, 'ops').changed, false);
  assert.equal(code(() => s.moveEndpoint(id, 'cluster')), 'scope_kind_mismatch');
});

test('onboarding links: idempotent issue, single use, expiry on the lab clock, unknown and hostile tokens, no zero-touch path', () => {
  const s = createSession();
  const a = s.issueLink('crew-lap-01'); const again = s.issueLink('crew-lap-01');
  assert.equal(again.token, a.token); assert.equal(again.reused, true); assert.match(a.token, /^MOCK-ONB-[0-9A-F]{10}$/); assert.match(a.label, /not a credential/);
  assert.equal(s.register(a.token).mode, 'audit');
  assert.equal(code(() => s.register(a.token)), 'link_used');
  assert.equal(code(() => s.issueLink('crew-lap-01')), 'already_enrolled');
  const b = s.issueLink('ops-desk-01');
  s.advance(BOUNDS.linkTtlMs - 1); assert.equal(s.issueLink('ops-desk-01').token, b.token, 'still valid one millisecond before it expires');
  s.advance(1);
  assert.equal(code(() => s.register(b.token)), 'link_expired');
  const c = s.issueLink('ops-desk-01'); assert.notEqual(c.token, b.token); assert.equal(c.reused, false);
  assert.equal(s.register(c.token).channel, 'intune');
  for (const bad of ['MOCK-ONB-0000000000', 'x', '', 'MOCK-ONB-' + 'F'.repeat(2000), '__proto__']) assert.equal(code(() => s.register(bad)), 'link_unknown', bad.slice(0, 20));
  assert.equal(code(() => s.register(5)), 'invalid_request');
  assert.equal(code(() => s.enrollChannel('manual')), 'no_zero_touch_path');
  assert.equal(code(() => s.enrollChannel('carrier-pigeon')), 'invalid_request');
  assert.equal(code(() => s.issueLink('nope')), 'unknown_endpoint');
  assert.equal(s.enrollChannel('jamf').count, 3, 'crew-lap-01 was already enrolled, so three Macs remain');
  assert.equal(s.enrollChannel('jamf').count, 0, 'enrolling twice enrolls nothing new');
});

test('a new device joins in the default group and enrolls through its OS channel; Linux gets a manual link', () => {
  const s = createSession();
  const lin = s.addDevice({ name: 'Linux box', os: 'linux', kind: 'workstation' });
  assert.equal(s.endpoint(lin).channel, 'manual');
  s.register(s.issueLink(lin).token);
  assert.equal(s.view().counts.enrolled, 1);
  assert.equal(s.run({}).findings[0].reason, undefined, 'a monitor rule never needs a surface');
});

test('the clock only moves forward and is bounded', () => {
  const s = createSession();
  for (const bad of [-1, NaN, Infinity, '5', null, BOUNDS.maxAdvanceMs + 1]) assert.equal(code(() => s.advance(bad)), 'invalid_request', String(bad));
  assert.equal(s.advance(0), 0); assert.equal(s.advance(1000), 1000);
});

test('a finding is not listed once the device is unknown or not enrolled: discovery is from enrolled devices only', () => {
  const s = createSession();
  s.enrollChannel('jamf');
  const r = s.run({});
  assert.ok(r.findings.every((f) => ['crew', 'fin'].includes(f.scopeId)));
  assert.equal(r.findings.some((f) => f.endpointId === 'ops-desk-01'), false);
});

test('the engine never reads the wall clock (time is the lab clock)', async () => {
  const fs = await import('node:fs');
  for (const f of ['engine.js', 'fleet.js', 'scenarios.js']) assert.doesNotMatch(fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /Date\.now|new Date\(|setTimeout|Math\.random/, f);
});
