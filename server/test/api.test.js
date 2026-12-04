import test from 'node:test';
import assert from 'node:assert/strict';
import { startLab } from './helpers.js';
import { SCENARIOS } from '../src/scenarios.js';

const enrollAll = async (lab, h) => { for (const c of ['jamf', 'intune', 'daemonset']) await lab.send('POST', '/api/enroll/channel', { channel: c }, h); };

test('GET /api/shelf answers the Demo Shelf URL from SHELF_URL (trailing slash trimmed), and null when unset', async () => {
  const lab = await startLab({ env: { SHELF_URL: 'https://shelf.example:8443/demo-shelf/' } });
  try {
    const r = await lab.get('/api/shelf');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { shelfUrl: 'https://shelf.example:8443/demo-shelf' });
  } finally { await lab.close(); }
  const none = await startLab({ env: {} });
  try { assert.deepEqual((await none.get('/api/shelf')).json, { shelfUrl: null }); } finally { await none.close(); }
});

test('GET /api/info: Mock only, Real not available with the owner\'s Endpoint Controller reason, the catalog, the sourced and unverified lists', async () => {
  const lab = await startLab();
  try {
    const i = (await lab.get('/api/info')).json;
    assert.equal(i.source, 'mock'); assert.equal(i.realAvailable, false); assert.equal(i.tier, 'Demo'); assert.equal(i.app, 'personal-agents-lab');
    assert.match(i.realReason, /Endpoint Controller/);
    assert.equal(i.catalog.sensors.length, 6); assert.equal(i.catalog.surfaces.length, 5);
    assert.deepEqual(i.catalog.modes, ['off', 'audit', 'enforce']); assert.deepEqual(i.catalog.actions, ['allow', 'warn', 'monitor', 'deny']);
    assert.deepEqual(i.catalog.artifactTypes.map((t) => t.id), ['skill', 'plugin', 'instruction-file', 'hook']);
    assert.ok(i.sourced.length >= 6 && i.unverified.length >= 6 && i.scenarios.length === 10);
    assert.match(JSON.stringify(i.sourced), /Jamf or Intune/);
    assert.equal((await lab.get('/api/health')).json.schema, 'demo-health/1');
  } finally { await lab.close(); }
});

test('POST /api/mode: exactly {source}; mock is fine, real and live are 409 with the reason, anything else is 400', async () => {
  const lab = await startLab();
  try {
    assert.deepEqual((await lab.send('POST', '/api/mode', { source: 'mock' })).json, { source: 'mock', realAvailable: false });
    for (const s of ['real', 'live']) { const r = await lab.send('POST', '/api/mode', { source: s }); assert.equal(r.status, 409); assert.equal(r.json.error, 'real_not_available'); assert.match(r.json.message, /Endpoint Controller/); }
    for (const body of [{}, { source: 'x' }, { source: 'mock', extra: 1 }, { source: 5 }, [], 'real']) assert.equal((await lab.send('POST', '/api/mode', body)).status, 400, JSON.stringify(body));
    assert.equal((await lab.get('/api/info')).json.source, 'mock', 'a refused switch changes nothing');
  } finally { await lab.close(); }
});

test('the fleet starts empty of enrollments; a run answers empty; enrolling, running and enforcing walk the whole story through the API', async () => {
  const lab = await startLab();
  try {
    const f0 = (await lab.get('/api/fleet')).json;
    assert.equal(f0.counts.enrolled, 0); assert.equal(f0.counts.devices, 12); assert.equal(f0.scopes.length, 4);
    assert.ok(f0.scopes.every((s) => s.mode === 'audit'), 'every group starts in audit');
    const empty = (await lab.send('POST', '/api/run', {})).json;
    assert.equal(empty.empty, true); assert.equal(empty.findings.length, 0); assert.equal(empty.runId, null);
    assert.equal((await lab.get('/api/run-observability')).json.record, null, 'an empty run leaves nothing behind');
    assert.equal((await lab.send('PUT', '/api/scopes/ops/mode', { mode: 'enforce', optIn: true })).json.error, 'scope_empty');
    await enrollAll(lab);
    const run = (await lab.send('POST', '/api/run', {})).json;
    assert.equal(run.summary.findings, 18); assert.equal(run.summary.byOutcome.blocked, 0);
    assert.equal(run.runId, 'run-1'); assert.match(run.trace.traceparent, /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    assert.ok(run.trace.hops.every((h) => /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/.test(h.traceparent)));
    assert.equal((await lab.send('POST', '/api/run', {})).json.newFindings, 0, 'running twice finds nothing new');
    assert.equal((await lab.send('PUT', '/api/scopes/ops/mode', { mode: 'enforce' })).json.error, 'enforce_needs_opt_in');
    const on = await lab.send('PUT', '/api/scopes/ops/mode', { mode: 'enforce', optIn: true });
    assert.equal(on.status, 200); assert.equal(on.json.changed, true);
    const found = (await lab.get('/api/findings')).json;
    assert.equal(found.findings.find((f) => f.id === 'ops-desk-01:endpoint-inventory:taskpilot').outcome, 'blocked');
    assert.equal(found.findings.find((f) => f.id === 'crew-lap-01:browser-activity:quillsheet').outcome, 'would-block', 'another group is still in audit');
    assert.equal((await lab.get('/api/findings?scope=nope')).status, 404);
    assert.equal((await lab.get('/api/findings?scope=ops')).json.findings.every((f) => f.scopeId === 'ops'), true);
  } finally { await lab.close(); }
});

test('refusals come back as named JSON errors with the right status', async () => {
  const lab = await startLab();
  try {
    const cases = [
      ['POST', '/api/enroll/register', { token: 'MOCK-ONB-0000000000' }, 404, 'link_unknown'],
      ['POST', '/api/enroll/link', { deviceId: 'nope' }, 404, 'unknown_endpoint'],
      ['POST', '/api/enroll/channel', { channel: 'manual' }, 409, 'no_zero_touch_path'],
      ['POST', '/api/enroll/channel', { channel: 'x' }, 400, 'invalid_request'],
      ['PUT', '/api/scopes/ops/mode', { mode: 'loud' }, 400, 'bad_mode'],
      ['PUT', '/api/scopes/nope/mode', { mode: 'audit' }, 404, 'unknown_scope'],
      ['PUT', '/api/scopes/ops/rules', { appId: 'lumen-chat', action: 'x' }, 400, 'bad_action'],
      ['PUT', '/api/scopes/ops/rules', { appId: 'nope', action: 'deny' }, 404, 'unknown_app'],
      ['PUT', '/api/scopes/cluster/namespaces', { name: 'Bad Name', named: true }, 400, 'bad_namespace'],
      ['POST', '/api/clock/advance', { ms: -1 }, 400, 'invalid_request'],
      ['POST', '/api/devices', { name: 'x'.repeat(61), os: 'windows', kind: 'workstation' }, 400, 'bad_name'],
      ['POST', '/api/scopes', { name: '' }, 400, 'bad_name'],
      ['PUT', '/api/endpoints/ops-desk-01/scope', { scopeId: 'cluster' }, 409, 'scope_kind_mismatch'],
      ['POST', '/api/scenario/nope', {}, 404, 'unknown_scenario'],
    ];
    for (const [m, p, b, status, error] of cases) { const r = await lab.send(m, p, b); assert.deepEqual([r.status, r.json.error], [status, error], `${m} ${p}`); assert.ok(r.json.message); }
  } finally { await lab.close(); }
});

test('unknown fields, prototype keys, wrong types and bodies that are not objects are refused; the server never crashes', async () => {
  const lab = await startLab();
  try {
    for (const [p, b] of [['/api/enroll/link', { deviceId: 'ops-desk-01', extra: 1 }], ['/api/enroll/link', '{"__proto__":{"x":1}}'], ['/api/devices', { name: 'x', os: 'windows', kind: 'workstation', admin: true }], ['/api/enroll/link', []], ['/api/enroll/link', '"str"'], ['/api/enroll/register', { token: { a: 1 } }]]) {
      const r = await lab.send('POST', p, b);
      assert.ok([400, 404].includes(r.status), `${p} ${JSON.stringify(b)} -> ${r.status}`);
    }
    assert.equal((await lab.send('POST', '/api/enroll/link', '{"deviceId":')).json.error, 'bad_json');
    assert.equal((await lab.send('POST', '/api/enroll/link', 'x', { 'content-type': 'text/plain' })).status, 415);
    const big = await lab.send('POST', '/api/devices', { name: 'x'.repeat(200 * 1024), os: 'windows', kind: 'workstation' });
    assert.equal(big.status, 413); assert.equal(big.json.error, 'too_large');
    assert.equal((await lab.get('/api/fleet')).status, 200);
  } finally { await lab.close(); }
});

test('hostile names: HTML-looking text is stored and returned as text, a template token is not expanded, and the host is a safe slug', async () => {
  const lab = await startLab();
  try {
    const d = await lab.send('POST', '/api/devices', { name: '<script>alert(1)</script> {{castBrand}}', os: 'macos', kind: 'workstation' });
    assert.equal(d.status, 201); assert.equal(d.json.name, '<script>alert(1)</script> {{castBrand}}'); assert.match(d.json.host, /^[a-z0-9.-]+\.lab\.example$/);
    const g = await lab.send('POST', '/api/scopes', { name: '<b>night</b>' });
    assert.equal(g.status, 201); assert.equal(g.json.name, '<b>night</b>'); assert.equal(g.json.mode, 'audit');
    const fleet = (await lab.get('/api/fleet?vertical=retail')).json;
    assert.equal(fleet.endpoints.find((e) => e.id === d.json.id).name, '<script>alert(1)</script> {{castBrand}}');
    assert.equal(fleet.scopes.find((s) => s.id === 'ops').name, 'Store operations', 'a seeded name follows the vertical');
  } finally { await lab.close(); }
});

test('security: foreign Host 421, cross-origin write 403, wrong content type 415; loopback and the lab-proxy name work', async () => {
  const lab = await startLab({ env: { LAB_ALLOWED_HOSTS: 'local.ping-devops.com' } });
  const http = await import('node:http');
  const withHost = (host) => new Promise((resolve, reject) => {
    const u = new URL(lab.base);
    const req = http.request({ host: u.hostname, port: u.port, path: '/api/info', headers: { host } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.end();
  });
  try {
    assert.equal(await withHost('evil.example'), 421);
    assert.equal(await withHost('local.ping-devops.com:8443'), 200);
    assert.equal(await withHost('127.0.0.1:7850'), 200);
    const r = await fetch(`${lab.base}/api/reset`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
    assert.equal(r.status, 403);
    const sf = await fetch(`${lab.base}/api/reset`, { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }, body: '{}' });
    assert.equal(sf.status, 403);
  } finally { await lab.close(); }
});

test('POST /api/scenario/:id runs on its own session, leaves a run record and trace, and never touches the workspace fleet', async () => {
  const lab = await startLab();
  try {
    for (const sc of SCENARIOS) { const r = await lab.send('POST', `/api/scenario/${sc.id}`, {}); assert.equal(r.status, 200, sc.id); assert.equal(r.json.ok, true, sc.id); }
    assert.equal((await lab.get('/api/fleet')).json.counts.enrolled, 0, 'the workspace fleet is untouched');
    const r = (await lab.send('POST', '/api/scenario/blocks-on-each-surface', {})).json;
    assert.ok(r.runId && r.trace.traceparent);
    const rec = (await lab.get('/api/run-observability')).json;
    assert.equal(rec.run.kind, 'scenario'); assert.equal(rec.run.scenarioId, 'blocks-on-each-surface');
    const none = (await lab.send('POST', '/api/scenario/nothing-enrolled-is-empty', {})).json;
    assert.equal(none.ok, true); assert.equal(none.runId, null, 'a scenario whose runs were all empty leaves no record');
  } finally { await lab.close(); }
});

test('the vertical picker: an unknown vertical is a 400 and creates nothing; a known one changes the words, never the numbers', async () => {
  const lab = await startLab();
  try {
    for (const p of ['/api/fleet', '/api/findings', '/api/stories', '/api/diagram']) assert.equal((await lab.get(`${p}?vertical=nope`)).status, 400, p);
    assert.equal((await lab.send('POST', '/api/run?vertical=nope', {}, { 'x-workspace': 'fresh1' })).status, 400);
    await enrollAll(lab);
    const a = (await lab.send('POST', '/api/run?vertical=airlines', {})).json; const h = (await lab.send('POST', '/api/run?vertical=health', {})).json;
    assert.deepEqual(a.summary, h.summary);
    assert.match(a.findings[0].scopeName, /Flight operations/); assert.match(h.findings[0].scopeName, /Ward operations/);
  } finally { await lab.close(); }
});

test('a repeated link, register, mode and rule are idempotent through the API', async () => {
  const lab = await startLab();
  try {
    const a = (await lab.send('POST', '/api/enroll/link', { deviceId: 'crew-lap-01' })).json; const b = (await lab.send('POST', '/api/enroll/link', { deviceId: 'crew-lap-01' })).json;
    assert.equal(a.token, b.token); assert.equal(b.reused, true);
    assert.equal((await lab.send('POST', '/api/enroll/register', { token: a.token })).status, 200);
    assert.equal((await lab.send('POST', '/api/enroll/register', { token: a.token })).json.error, 'link_used');
    assert.equal((await lab.send('PUT', '/api/scopes/ops/mode', { mode: 'off' })).json.changed, true);
    assert.equal((await lab.send('PUT', '/api/scopes/ops/mode', { mode: 'off' })).json.changed, false);
    assert.equal((await lab.send('PUT', '/api/scopes/ops/rules', { appId: 'chathub', action: 'deny' })).json.changed, true);
    assert.equal((await lab.send('PUT', '/api/scopes/ops/rules', { appId: 'chathub', action: 'deny' })).json.changed, false);
    assert.equal((await lab.send('POST', '/api/reset', {})).status, 200); assert.equal((await lab.send('POST', '/api/reset', {})).status, 200);
    assert.equal((await lab.get('/api/fleet')).json.counts.enrolled, 0);
  } finally { await lab.close(); }
});
