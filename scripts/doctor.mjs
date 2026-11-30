// Preflight: the same checks GET /api/health reports from (one per scenario, with its expected result, the fleet, the stories and the diagram), plus the netguard self-test,
// a real pass through the HTTP API on a throwaway loopback port, and whether the lab's port is free. Prints only pass/fail lines.
// Exit 1 on failure.
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => import(pathToFileURL(path.join(root, p)));
const { installNetguard, netguardSelfTest } = await load('server/src/netguard.js');
const guard = installNetguard();

const { runChecks } = await load('server/src/checks.js');
let failed = 0;
const report = (level, name, detail) => { if (level === 'fail') failed++; console.log(`${level.toUpperCase().padEnd(4)}  ${name}: ${detail}`); };
for (const c of runChecks()) report(c.level, c.id, c.detail);

const self = await netguardSelfTest();
report(self.ok ? 'pass' : 'fail', 'netguard-self-test', self.ok ? `${self.blocked} outbound attempts were refused and recorded` : self.detail);

try {
  const { createApp, startHttpServer } = await load('server/src/app.js');
  const { SCENARIOS } = await load('server/src/scenarios.js');
  const { validateConfig } = await load('server/src/customer.js'); // the doctor never reads the author's own customer.config.json
  const app = createApp({ customer: validateConfig({}), log: () => {} }); // no stdout lines from the doctor's own runs
  const { server, url } = await startHttpServer({ port: 0, host: '127.0.0.1', app });
  try {
    const base = url.replace(/\/$/, '');
    const h = { 'content-type': 'application/json', origin: base };
    const send = async (method, p, body) => { const r = await fetch(`${base}${p}`, { method, headers: h, body: JSON.stringify(body ?? {}) }); return { status: r.status, json: await r.json() }; };
    const post = (p, body) => send('POST', p, body);
    const health = await (await fetch(`${base}/api/health`)).json();
    report(health.schema === 'demo-health/1' ? 'pass' : 'fail', 'http-health', `schema ${health.schema}`);
    const info = await (await fetch(`${base}/api/info`)).json();
    report(info.source === 'mock' && info.realAvailable === false ? 'pass' : 'fail', 'http-info', 'mock, Real not available');
    const live = await post('/api/mode', { source: 'live' });
    report(live.status === 409 ? 'pass' : 'fail', 'http-mode', `a switch to live is refused (${live.status})`);
    for (const sc of SCENARIOS) {
      const r = await post(`/api/scenario/${sc.id}`);
      report(r.status === 200 && r.json.ok ? 'pass' : 'fail', `http-scenario:${sc.id}`, `${r.json.checks?.length ?? 0} expected results through the API`);
    }
    const badMode = await send('PUT', '/api/scopes/ops/mode', { mode: 'loud' });
    report(badMode.status === 400 && badMode.json.error === 'bad_mode' ? 'pass' : 'fail', 'http-bad-mode', 'an unknown mode is refused with a named error');
    const empty = await post('/api/run', {});
    report(empty.status === 200 && empty.json.empty === true && empty.json.findings.length === 0 ? 'pass' : 'fail', 'http-empty-run', 'a run with nothing enrolled answers empty, with a reason');
    const noOptIn = await send('PUT', '/api/scopes/ops/mode', { mode: 'enforce' });
    report(noOptIn.status === 409 && noOptIn.json.error === 'enforce_needs_opt_in' ? 'pass' : 'fail', 'http-enforce-opt-in', 'enforce without an opt-in is refused with a named error');
    for (const channel of ['jamf', 'intune', 'daemonset']) await post('/api/enroll/channel', { channel });
    const ran = await post('/api/run', {});
    report(ran.json.summary?.findings === 18 && ran.json.summary.byOutcome.blocked === 0 ? 'pass' : 'fail', 'http-run', 'a run after the zero-touch enrollment finds 18 findings and blocks none (audit)');
    const rec = await (await fetch(`${base}/api/run-observability`)).json();
    report(rec.record && !rec.record.error ? 'pass' : 'fail', 'http-run-observability', 'the run left a record for the observability panel');
    const story = await (await fetch(`${base}/api/stories`)).json();
    report(story.stories?.length === 10 && !/\{\{/.test(JSON.stringify(story)) ? 'pass' : 'fail', 'http-story', 'ten stories, no unfilled token');
    const dia = await (await fetch(`${base}/api/diagram?name=personal-agents`)).json();
    report(dia.name === 'personal-agents' && dia.steps?.length >= 6 ? 'pass' : 'fail', 'http-diagram', 'the diagram loads by name');
    const reset = await post('/api/reset');
    report(reset.json.reset === 'ok' ? 'pass' : 'fail', 'http-reset', `cleared ${reset.json.cleared} runs`);
  } finally { app.locals.health.stop(); await new Promise((res) => server.close(res)); }
} catch (e) { report('fail', 'http-cycle', `the HTTP pass could not run: ${String(e.message).slice(0, 100)}`); }

report(guard.attempts.length === 0 ? 'pass' : 'fail', 'zero-outbound', `${guard.attempts.length} real outbound attempts during the doctor run`);

const port = Number(process.env.PORT) || 7850;
await new Promise((resolve) => {
  const s = net.createServer();
  s.once('error', (e) => { report('fail', 'port-free', `${port} is not free (${e.code})`); resolve(); });
  s.listen(port, '127.0.0.1', () => s.close(() => { report('pass', 'port-free', `${port} is free (7850 is PROVISIONAL: claimed provisionally, not registered)`); resolve(); }));
});
process.exit(failed ? 1 : 0);
