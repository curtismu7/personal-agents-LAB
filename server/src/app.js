// The Express API (everything under /api/) and the built web page (web/dist), when there is one.
// One in-memory lab state per WORKSPACE (rule 13, header X-Workspace, default "default"): a session (the devices, the rollout groups, the links, the
// findings, the lab clock), a run log and the last run (for the what-this-run-left-behind panel). Reset clears one workspace only.
// Mock only: Real answers 409 with a plain reason (rule 19).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { BANNER, LAB_MODEL, SOURCED, SOURCE_NAME, UNVERIFIED } from './banner.js';
import { BOUNDS } from './bounds.js';
import { runChecks as defaultChecks } from './checks.js';
import { castForVertical, loadCustomerConfig, publicConfig } from './customer.js';
import { DIAGRAM_NAMES, buildDiagram, hasDiagram } from './diagramData.js';
import { allPassed } from './doctor.js';
import { createSession } from './engine.js';
import { LabError, invalidRequest } from './errors.js';
import { ACTIONS, APPS, ARTIFACT_TYPES, CHANNELS, MODES, OUTCOMES, SENSORS, SURFACES } from './fleet.js';
import { createHealth } from './health.js';
import { MAX_RUNS, STREAMS, buildRunRecord, decisionLine, eventsFor, spanMs, traceFor } from './runObs.js';
import { RunObsError } from './runObservability.js';
import { mountShelfRoute } from './shelfLink.js';
import { jsonWritesOnly, makeHostCheck, sameOriginWrites } from './safety.js';
import { SCENARIOS, describeScenarios, findScenario, runScenario } from './scenarios.js';
import { createRunLog } from './state.js';
import { buildStories } from './stories.js';
import { storyResponse } from './storyRoute.js';
import { buildTalkTrack } from './talkTrack.js';
import { WorkspaceError, createWorkspaces, workspaceFrom } from './workspaces.js';

const { version } = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../package.json'), 'utf8'));
export const NOT_REAL = 'Real mode needs the owner\'s Endpoint Controller, which this lab does not have. It stays simulated: nothing here is faked as real.';
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function onlyFields(body, allowed, what) {
  if (!isPlainObject(body)) throw invalidRequest(`${what} must be a JSON object`);
  for (const k of Object.keys(body)) if (!allowed.includes(k)) throw invalidRequest(`${what}: unknown field "${k.slice(0, 40)}"`);
  return body;
}

// One workspace's state. `lastRun` is the run the observability panel shows (a live run or a scenario run).
function createLabState() {
  let seq = 0;
  return { session: createSession(), runLog: createRunLog(), lastRun: null, nextRunId: () => `run-${++seq}` };
}

const sayLine = (line) => process.stdout.write(`${line}\n`);

export function createApp({
  env = process.env, runChecks = () => defaultChecks(env), customer = loadCustomerConfig({ env }), log = sayLine, now = Date.now, distDir = DIST,
  health = createHealth({ demoId: 'personal-agents-lab', demoName: 'Personal Agents LAB', version, runChecks, allPassed, mockOnly: () => true }),
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(makeHostCheck(env));
  app.use(sameOriginWrites);
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff'); res.set('Cache-Control', 'no-store');
    res.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'");
    next();
  });
  app.use(jsonWritesOnly);
  app.use(express.json({ limit: BOUNDS.maxBodyBytes, strict: true }));

  const workspaces = createWorkspaces({ build: () => createLabState() });
  // The workspace of a request: a bad X-Workspace is a 400 with a message, never silently the default.
  // A workspace this call had to build is announced with X-Workspace-Fresh: 1, so a tab that already used its id can tell that the server forgot it
  // (the 20-workspace cap, a restart) and say so instead of silently showing defaults.
  const wsOf = (req, res) => {
    const { ws, created } = workspaces.acquire(workspaceFrom(req));
    if (created) res.set('X-Workspace-Fresh', '1');
    return ws;
  };
  // The vocabulary of a request (?vertical=): an unknown vertical is a 400, checked BEFORE a workspace is touched.
  const castOf = (req) => {
    const pick = castForVertical(customer, req.query.vertical);
    if (!pick) throw new LabError('unknown_vertical', 'no such vertical', 400);
    return pick.cast;
  };

  app.use('/api/health', health.router);
  // GET /api/shelf: the Demo Shelf URL for the header's Shelf link (shared/shelf-link-server; SHELF_URL, null when unset).
  const shelf = express.Router();
  mountShelfRoute(shelf, { env });
  app.use('/api', shelf);

  // Every run leaves the same things behind: one stdout line per decision, the last-run record for the panel and a trace. An empty run (nothing
  // enrolled) leaves nothing: there was no decision to log.
  function recordRun(ws, { kind, scenarioId = null, run }) {
    const runId = ws.nextRunId();
    const baseMs = now();
    const events = eventsFor(run, { baseMs });
    for (const e of events) log(decisionLine(e, runId));
    ws.lastRun = { id: runId, startedAt: new Date(baseMs).toISOString(), endedAt: new Date(baseMs + spanMs(events, baseMs)).toISOString(), events, kind, scenarioId };
    return { runId, trace: traceFor(run, runId) };
  }

  const catalog = () => ({
    sensors: SENSORS, artifactTypes: ARTIFACT_TYPES, surfaces: Object.values(SURFACES), apps: APPS, modes: MODES, actions: ACTIONS, channels: CHANNELS, outcomes: OUTCOMES,
  });

  app.get('/api/info', (req, res) => {
    const ws = wsOf(req, res);
    res.json({
      app: 'personal-agents-lab', version, tier: 'Demo',
      source: 'mock', mode: 'mock', realAvailable: false, realReason: NOT_REAL,
      banner: BANNER, unverified: UNVERIFIED, sourced: SOURCED, sourceName: SOURCE_NAME, labModel: LAB_MODEL, catalog: catalog(),
      bounds: BOUNDS, scenarios: SCENARIOS.map((s) => s.id), runsSinceReset: ws.runLog.count(),
      workspace: workspaceFrom(req), name: customer.config.name,
    });
  });

  app.post('/api/mode', (req, res) => {
    const body = req.body;
    const keys = isPlainObject(body) ? Object.keys(body) : [];
    if (keys.length !== 1 || keys[0] !== 'source' || typeof body.source !== 'string') {
      return res.status(400).json({ error: 'bad_request', message: 'send exactly { "source": "mock" } or { "source": "real" }' });
    }
    if (body.source === 'mock') return res.json({ source: 'mock', realAvailable: false });
    if (body.source === 'real' || body.source === 'live') return res.status(409).json({ error: 'real_not_available', message: NOT_REAL });
    return res.status(400).json({ error: 'bad_request', message: 'source must be "mock" or "real"' });
  });

  app.get('/api/scenarios', (_req, res) => res.json({ banner: BANNER, scenarios: describeScenarios() }));

  // A scenario runs on its own session, never on the workspace's. Its run leaves the same traces and records as a live run.
  // (Every route checks its input BEFORE it touches a workspace: a request that is going to be refused creates nothing and evicts nothing.)
  app.post('/api/scenario/:id', (req, res) => {
    const sc = findScenario(req.params.id);
    if (!sc) return res.status(404).json({ error: 'unknown_scenario', message: 'no such scenario' });
    const cast = castOf(req);
    const ws = wsOf(req, res);
    const out = runScenario(sc.id, cast);
    const lastRun = [...out.result.steps].reverse().find((st) => st.ok && st.findings && !st.empty);
    ws.runLog.add({ kind: 'scenario', id: out.id, ok: out.ok });
    res.json({ ...out, ...(lastRun ? recordRun(ws, { kind: 'scenario', scenarioId: sc.id, run: lastRun }) : { runId: null, trace: null }) });
  });

  // The fleet: devices, rollout groups, links, the clock and the counts. ?vertical= fills the seeded names.
  app.get('/api/fleet', (req, res) => { const cast = castOf(req); res.json(wsOf(req, res).session.view(cast)); });
  app.get('/api/findings', (req, res) => {
    const cast = castOf(req);
    const s = wsOf(req, res).session;
    const scopeId = typeof req.query.scope === 'string' ? req.query.scope : undefined;
    if (scopeId !== undefined) s.scope(scopeId); // 404 unknown_scope
    const findings = s.findings(cast, scopeId); const artifacts = s.artifacts(cast, scopeId);
    res.json({ findings, artifacts, summary: s.summarize(findings, artifacts) });
  });

  // ---- onboarding
  app.post('/api/enroll/link', (req, res) => { const b = onlyFields(req.body, ['deviceId'], 'link'); res.json(wsOf(req, res).session.issueLink(b.deviceId)); });
  app.post('/api/enroll/register', (req, res) => { const b = onlyFields(req.body, ['token'], 'register'); res.json(wsOf(req, res).session.register(b.token)); });
  app.post('/api/enroll/channel', (req, res) => { const b = onlyFields(req.body, ['channel'], 'channel'); res.json(wsOf(req, res).session.enrollChannel(b.channel)); });
  app.post('/api/clock/advance', (req, res) => { const b = onlyFields(req.body, ['ms'], 'advance'); res.json({ clockMs: wsOf(req, res).session.advance(b.ms) }); });

  // ---- devices and groups
  app.post('/api/devices', (req, res) => {
    const b = onlyFields(req.body, ['name', 'os', 'kind', 'scopeId'], 'device');
    const s = wsOf(req, res).session;
    const id = s.addDevice(b);
    res.status(201).json(s.endpoint(id, castOf(req)));
  });
  app.post('/api/scopes', (req, res) => {
    const b = onlyFields(req.body, ['name'], 'group');
    const s = wsOf(req, res).session;
    res.status(201).json(s.scope(s.createScope(b.name), castOf(req)));
  });
  app.put('/api/endpoints/:id/scope', (req, res) => { const b = onlyFields(req.body, ['scopeId'], 'move'); res.json(wsOf(req, res).session.moveEndpoint(req.params.id, b.scopeId)); });

  // ---- policy
  app.put('/api/scopes/:id/mode', (req, res) => { const b = onlyFields(req.body, ['mode', 'optIn'], 'mode'); res.json(wsOf(req, res).session.setMode(req.params.id, b.mode, b.optIn)); });
  app.put('/api/scopes/:id/rules', (req, res) => { const b = onlyFields(req.body, ['appId', 'action'], 'rule'); res.json(wsOf(req, res).session.setRule(req.params.id, b.appId, b.action)); });
  app.put('/api/scopes/:id/namespaces', (req, res) => { const b = onlyFields(req.body, ['name', 'named'], 'namespace'); res.json(wsOf(req, res).session.setNamespace(req.params.id, b.name, b.named)); });

  // ---- a run: discovery plus evaluation
  app.post('/api/run', (req, res) => {
    const b = onlyFields(req.body ?? {}, ['scopeId'], 'run');
    const cast = castOf(req);
    const ws = wsOf(req, res);
    const run = ws.session.run({ scopeId: b.scopeId, cast });
    if (run.empty) return res.json({ ...run, runId: null, trace: null });
    ws.runLog.add({ kind: 'run', runNo: run.runNo });
    res.json({ ...run, ...recordRun(ws, { kind: 'live', run }) });
  });

  // The vertical packs and customer.config (rules 10 and 12): stories and the talk track with the cast filled in. ?vertical= picks a pack.
  app.get('/api/stories', (req, res) => {
    const pick = castForVertical(customer, req.query.vertical);
    if (!pick) return res.status(400).json({ error: 'unknown_vertical', message: 'no such vertical' });
    res.json({ ...publicConfig(customer), vertical: pick.vertical, cast: pick.cast, stories: buildStories(pick.cast), talkTrack: buildTalkTrack(pick.cast), banner: BANNER, unverified: UNVERIFIED });
  });
  // Story mode wording (shared/story/README.md): parsed once per file change; a wording problem is a 500 that names it and never a server path.
  app.get('/api/story', (_req, res) => { const r = storyResponse(); res.status(r.status).json(r.body); });
  app.all('/api/story', (_req, res) => res.set('Allow', 'GET').status(405).json({ error: 'method_not_allowed', message: 'GET only' }));

  // Rule 17: the diagram by name, from diagram-studio data.
  app.get('/api/diagram', (req, res) => {
    const name = req.query.name === undefined ? DIAGRAM_NAMES[0] : req.query.name;
    if (!hasDiagram(name)) return res.status(404).json({ error: 'unknown_diagram', message: `no diagram with that name; the lab has: ${DIAGRAM_NAMES.join(', ')}` });
    res.json(buildDiagram(castOf(req), name));
  });

  // Rule 27: what the last run of this workspace left behind. null before any run.
  app.get('/api/run-observability', async (req, res, next) => {
    try {
      const ws = wsOf(req, res);
      res.json({ record: await buildRunRecord(ws.lastRun, { clock: now }), run: ws.lastRun ? { id: ws.lastRun.id, kind: ws.lastRun.kind, scenarioId: ws.lastRun.scenarioId } : null, streams: STREAMS, maxRuns: MAX_RUNS });
    } catch (e) { next(e); }
  });

  // Reset clears this workspace only (its session, run log and last run) and gives its slot back.
  app.post('/api/reset', (req, res) => {
    const id = workspaceFrom(req);
    const cleared = workspaces.peek(id)?.runLog.reset() ?? 0;
    workspaces.reset(id);
    res.json({ reset: 'ok', cleared, workspace: id });
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found', message: 'no such endpoint' }));

  // The built web page (web/dist), when there is one: tests and the doctor run without it. Any other GET gets index.html (hash routing needs only /).
  const indexHtml = path.join(distDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(distDir, { index: false, fallthrough: true }));
    app.get(/^\/(?!api(\/|$)|assets\/).*/, (_req, res) => res.sendFile('index.html', { root: distDir })); // (a `root` keeps the dotfile check to the path INSIDE dist: a lab installed under ~/.local or a .worktrees directory still serves its page) // a missing /assets file is a 404, never the page (an HTML body parsed as a script is a silent blank page)
  }
  app.use((_req, res) => res.status(404).json({ error: 'not_found', message: 'Not found. The web page is not built here (npm run build); the API is under /api.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof LabError) return res.status(err.status).json({ error: err.code, message: err.message });
    if (err instanceof WorkspaceError) return res.status(err.status).json({ error: err.code, message: err.message });
    if (err instanceof RunObsError) return res.status(err.status || 400).json({ error: err.code, message: err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_json', message: 'the body is not valid JSON' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'too_large', message: `the body is over ${Number.isInteger(err.limit) ? err.limit : BOUNDS.maxBodyBytes} bytes` });
    if (err?.type === 'charset.unsupported' || err?.type === 'encoding.unsupported') return res.status(415).json({ error: 'unsupported_encoding', message: 'send the body as utf-8 JSON' });
    // Express's own client errors (a malformed percent-escape in a path, for example) carry a 4xx status: honour it with a generic message.
    const status = Number(err?.status ?? err?.statusCode);
    if (Number.isInteger(status) && status >= 400 && status < 500) return res.status(status).json({ error: 'bad_request', message: 'the request could not be read' });
    // A real 500 is logged (the error's name and a short, line-free message; never the request) so it is not silent.
    process.stderr.write(`${new Date().toISOString()} personal-agents-lab internal_error ${String(err?.name).slice(0, 40)}: ${String(err?.message).replace(/[\r\n]+/g, ' ').slice(0, 160)}\n`);
    return res.status(500).json({ error: 'internal_error', message: 'something went wrong in the lab' });
  });

  app.locals.health = health;
  return app;
}

export function startHttpServer({ port, host, app }) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const a = server.address();
      resolve({ server, url: `http://${a.family === 'IPv6' ? `[${a.address}]` : a.address}:${a.port}/` });
    });
    server.once('error', reject);
  });
}

export { DEFAULT_PORT } from './safety.js';
