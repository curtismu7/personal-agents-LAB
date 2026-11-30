import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp, startHttpServer } from '../server/src/app.js';
import { validateConfig } from '../server/src/customer.js';
import { createHealth } from '../server/src/health.js';
import { reset } from './reset.mjs';

async function lab() {
  const health = createHealth({ demoId: 'test', demoName: 'test', runChecks: () => [], allPassed: () => true, intervalMs: 3_600_000 });
  const { server, url } = await startHttpServer({ port: 0, host: '127.0.0.1', app: createApp({ health, customer: validateConfig({}), log: () => {} }) });
  const base = url.replace(/\/$/, '');
  const run = (ws) => fetch(`${base}/api/enroll/channel`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'x-workspace': ws }, body: JSON.stringify({ channel: 'jamf' }) });
  const requests = async (ws) => (await (await fetch(`${base}/api/fleet`, { headers: { 'x-workspace': ws } })).json()).counts.enrolled;
  return { base, run, requests, stop: () => { health.stop(); return new Promise((r) => server.close(r)); } };
}

test('npm run reset takes a workspace id: it clears that workspace only, and the default when none is given', async () => {
  const l = await lab();
  try {
    await l.run('default'); await l.run('alpha'); await l.run('beta');
    assert.deepEqual([await l.requests('default'), await l.requests('alpha'), await l.requests('beta')], [4, 4, 4]);
    const a = await reset(l.base, 'alpha');
    assert.deepEqual([a.reset, a.workspace], ['ok', 'alpha']);
    assert.deepEqual([await l.requests('default'), await l.requests('alpha'), await l.requests('beta')], [4, 0, 4]);
    assert.equal((await reset(l.base)).workspace, 'default');
    assert.deepEqual([await l.requests('default'), await l.requests('beta')], [0, 4]);
  } finally { await l.stop(); }
});

test('reset refuses a bad workspace id and any host that is not loopback', async () => {
  await assert.rejects(() => reset('http://127.0.0.1:1', 'Bad Id'), /workspace must be/);
  await assert.rejects(() => reset('http://lab.example:7850', 'default'), /loopback only/);
});
