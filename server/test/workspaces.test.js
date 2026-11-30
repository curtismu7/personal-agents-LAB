import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaces, validWorkspace, MAX_WORKSPACES } from '../src/workspaces.js';
import { startLab } from './helpers.js';

test('workspaces: default exists, ids are validated, the cap spares the default, reset gives the slot back', () => {
  const ws = createWorkspaces({ build: (id) => ({ id }), max: 2 });
  assert.equal(ws.get().id, 'default');
  ws.get('a'); ws.get('b');
  ws.get('a'); // a is now the most recently used
  assert.equal(ws.get('c').id, 'c');
  assert.deepEqual(ws.ids().sort(), ['a', 'c', 'default'], 'the least recently used (b) was forgotten, never a refusal, and the default stays');
  ws.reset('a');
  assert.deepEqual(ws.ids().sort(), ['c', 'default']);
  for (const bad of ['', 'A', '-x', 'a'.repeat(33), 'a b', '__proto__', 5, null]) assert.equal(validWorkspace(bad), false, String(bad));
  assert.throws(() => ws.get('Bad Id'), (e) => e.code === 'bad_workspace');
  assert.equal(MAX_WORKSPACES, 20);
});

test('the fleet, the clock and the last run are per workspace; Reset clears one only', async () => {
  const lab = await startLab();
  try {
    const w = (id) => ({ 'x-workspace': id });
    assert.equal((await lab.send('POST', '/api/enroll/channel', { channel: 'jamf' }, w('alpha'))).json.count, 4);
    assert.equal((await lab.get('/api/fleet', w('alpha'))).json.counts.enrolled, 4);
    assert.equal((await lab.get('/api/fleet')).json.counts.enrolled, 0, 'the default workspace keeps its own fleet');
    await lab.send('POST', '/api/clock/advance', { ms: 400 }, w('alpha'));
    assert.equal((await lab.get('/api/fleet', w('alpha'))).json.clockMs, 400);
    assert.equal((await lab.get('/api/fleet')).json.clockMs, 0, 'the default clock did not move');
    await lab.send('POST', '/api/run', {}, w('alpha'));
    assert.equal((await lab.get('/api/run-observability')).json.record, null, 'the default workspace has no run');
    assert.ok((await lab.get('/api/run-observability', w('alpha'))).json.record);
    const r = await lab.send('POST', '/api/reset', {}, w('alpha'));
    assert.equal(r.json.workspace, 'alpha'); assert.equal(r.json.cleared, 1);
    assert.equal((await lab.send('POST', '/api/reset', {}, w('alpha'))).json.cleared, 0, 'Reset twice is fine');
    assert.equal((await lab.get('/api/run-observability', w('alpha'))).json.record, null);
    assert.equal((await lab.get('/api/fleet', w('alpha'))).json.counts.enrolled, 0, 'alpha is back to an empty fleet');
  } finally { await lab.close(); }
});

test('a bad X-Workspace is a 400 with a message; the cap forgets the least recently used workspace and the default is always admitted', async () => {
  const lab = await startLab();
  try {
    for (const bad of ['', 'A', 'a b', 'x'.repeat(33), '-x']) {
      const r = await lab.get('/api/fleet', { 'x-workspace': bad });
      assert.equal(r.status, 400, JSON.stringify(bad));
      assert.equal(r.json.error, 'bad_workspace');
    }
    await lab.send('POST', '/api/enroll/channel', { channel: 'jamf' }, { 'x-workspace': 'w0' }); // w0 is the oldest
    for (let i = 1; i < MAX_WORKSPACES; i++) assert.equal((await lab.get('/api/fleet', { 'x-workspace': `w${i}` })).status, 200);
    assert.equal((await lab.get('/api/fleet', { 'x-workspace': 'one-too-many' })).status, 200, 'a new tab past the cap is admitted');
    assert.equal((await lab.get('/api/fleet', { 'x-workspace': 'w0' })).json.counts.enrolled, 0, 'the oldest workspace (w0) was forgotten: it starts fresh');
    assert.equal((await lab.get('/api/fleet')).status, 200, 'the default workspace is always admitted');
  } finally { await lab.close(); }
});
