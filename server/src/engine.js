// The lab's engine: ONE session per workspace. It holds the managed devices, the rollout groups (scopes), the one-time onboarding links, what
// discovery found and the policy per group, and it answers every question the page and the scenarios ask. Mock only: nothing here reads the wall
// clock or a timer (a test enforces it); time is the lab clock, moved by `advance`. Every refusal is a named LabError.
//
// Lab model, UNVERIFIED (the deck names the sensors, the surfaces, the modes and the actions; the rest is this lab's own):
//  - every group starts in audit mode with a starter policy; enforce needs an explicit opt-in AND a run that evaluated the group while it was in audit;
//  - discovery does not depend on the mode (sensors still report in "off"; only the policy evaluation is switched off);
//  - a one-time link lives 15 lab minutes and works once.
import { createHash } from 'node:crypto';
import { BOUNDS } from './bounds.js';
import {
  ACTIONS, ARTIFACT_TYPES, CHANNELS, FLEET, KIND_IDS, MODES, OS_IDS, OUTCOMES, SENSORS, SENSOR_IDS, SURFACES, ZERO_TOUCH, appById, decide, surfaceFor,
} from './fleet.js';
import { fill } from './cast.js';
import {
  LabError, alreadyEnrolled, badAction, badMode, badName, badNamespace, enforceNeedsAuditFirst, enforceNeedsOptIn, invalidRequest, linkExpired, linkUnknown,
  linkUsed, noNamedNamespace, noZeroTouchPath, scopeEmpty, tooMany, unknownApp, unknownEndpoint, unknownScope,
} from './errors.js';

// C0/C1 controls and Unicode format characters (bidi overrides, zero-width) can make shown text differ from what it says.
// eslint-disable-next-line no-control-regex
const HAS_CONTROL = /[\u0000-\u001f\u007f-\u009f\p{Cf}\p{Zl}\p{Zp}]/u;
const NAMESPACE = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;
const TOKEN = /^MOCK-ONB-[0-9A-F]{10}$/;
const CHANNEL_OF = Object.freeze({ windows: 'intune', macos: 'jamf', linux: 'manual' });

export function validateName(name, what = 'name') {
  if (typeof name !== 'string') throw badName(`${what} must be text`);
  const t = name.trim();
  if (!t) throw badName(`${what} must not be empty`);
  if ([...t].length > BOUNDS.maxNameChars) throw badName(`${what} must be at most ${BOUNDS.maxNameChars} characters`);
  if (HAS_CONTROL.test(t)) throw badName(`${what} must not contain control or invisible characters`);
  return t;
}
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'device';
const oneOf = (v, list, make) => { if (typeof v !== 'string' || !list.includes(v)) throw make(list); return v; };

export function createSession() {
  const clock = { ms: 0 };
  const scopes = new Map();
  const endpoints = new Map();
  const links = new Map();
  const found = new Map();      // finding id -> base finding
  const foundArtifacts = new Map();
  let linkSeq = 0; let deviceSeq = 0; let scopeSeq = 0; let runNo = 0;

  for (const s of FLEET.scopes) {
    scopes.set(s.id, { id: s.id, name: s.name, kind: s.kind, seeded: true, mode: 'audit', optedIn: false, auditRuns: 0, rules: { ...FLEET.starterPolicy }, namespaces: s.kind === 'cluster' ? Object.fromEntries(s.namespaces.map((n) => [n, false])) : null });
  }
  for (const e of FLEET.endpoints) {
    endpoints.set(e.id, { id: e.id, name: e.name, host: e.host, os: e.os, kind: e.kind, scopeId: e.scope, channel: e.channel, browserPlugin: e.browserPlugin, signals: e.signals, artifacts: e.artifacts, seeded: true, enrolled: false, enrolledAt: null, via: null });
  }

  const ep = (id) => { const e = typeof id === 'string' ? endpoints.get(id) : null; if (!e) throw unknownEndpoint(); return e; };
  const sc = (id) => { const s = typeof id === 'string' ? scopes.get(id) : null; if (!s) throw unknownScope(); return s; };
  const enrolledIn = (scopeId) => [...endpoints.values()].filter((e) => e.enrolled && e.scopeId === scopeId);
  const named = (scope) => (scope.namespaces ? Object.entries(scope.namespaces).filter(([, v]) => v).map(([k]) => k) : []);
  const label = (entity, field, cast) => (entity.seeded && cast ? fill(entity[field], cast) : entity[field]);

  // ---- links and enrollment
  const linkView = (l) => ({
    token: l.token, deviceId: l.deviceId, channel: l.channel, issuedAtMs: l.issuedAtMs, expiresAtMs: l.expiresAtMs,
    state: l.usedAtMs !== null ? 'used' : clock.ms >= l.expiresAtMs ? 'expired' : 'issued',
    url: `https://onboard.lab.example/enroll?code=${l.token}`,
    label: 'a lab mock one-time link, not a credential',
  });
  const activeLinkFor = (deviceId) => [...links.values()].find((l) => l.deviceId === deviceId && l.usedAtMs === null && clock.ms < l.expiresAtMs) || null;
  function issueLink(deviceId) {
    const e = ep(deviceId);
    if (e.enrolled) throw alreadyEnrolled();
    const existing = activeLinkFor(e.id);
    if (existing) return { ...linkView(existing), reused: true };
    if (links.size >= BOUNDS.maxLinks) {
      for (const [k, l] of links) { if (links.size < BOUNDS.maxLinks) break; if (l.usedAtMs !== null || clock.ms >= l.expiresAtMs) links.delete(k); }
      if (links.size >= BOUNDS.maxLinks) throw tooMany('onboarding links', BOUNDS.maxLinks);
    }
    linkSeq += 1;
    const token = `MOCK-ONB-${createHash('sha256').update(`personal-agents-lab|${linkSeq}|${e.id}`).digest('hex').slice(0, 10).toUpperCase()}`;
    const l = { token, deviceId: e.id, channel: e.channel, issuedAtMs: clock.ms, expiresAtMs: clock.ms + BOUNDS.linkTtlMs, usedAtMs: null };
    links.set(token, l);
    return { ...linkView(l), reused: false };
  }
  // The agent starts on the device and registers with the link it was given. Idempotent in effect: a second use is refused, never a second enrollment.
  function register(token) {
    if (typeof token !== 'string') throw invalidRequest('token must be text');
    const l = token.length <= 64 && TOKEN.test(token) ? links.get(token) : null;
    if (!l) throw linkUnknown();
    if (l.usedAtMs !== null) throw linkUsed();
    if (clock.ms >= l.expiresAtMs) throw linkExpired();
    const e = ep(l.deviceId);
    if (e.enrolled) throw alreadyEnrolled();
    l.usedAtMs = clock.ms;
    e.enrolled = true; e.enrolledAt = clock.ms; e.via = l.channel;
    return { deviceId: e.id, channel: l.channel, enrolledAtMs: clock.ms, scopeId: e.scopeId, mode: scopes.get(e.scopeId).mode };
  }
  // The MDM (or the daemon set) pushes the agent and its link to every device it manages that is not enrolled yet. Enrolling twice enrolls nothing new.
  function enrollChannel(channel) {
    oneOf(channel, CHANNELS, (list) => invalidRequest(`channel must be one of ${list.join(', ')}`));
    if (!ZERO_TOUCH.includes(channel)) throw noZeroTouchPath('Manual enrollment');
    const done = [];
    for (const e of endpoints.values()) {
      if (e.channel !== channel || e.enrolled) continue;
      const l = issueLink(e.id);
      register(l.token);
      done.push(e.id);
    }
    return { channel, enrolled: done, count: done.length };
  }

  // ---- devices and groups
  function addDevice({ name, os, kind, scopeId } = {}) {
    const n = validateName(name, 'device name');
    oneOf(os, OS_IDS, (list) => invalidRequest(`os must be one of ${list.join(', ')}`));
    oneOf(kind, KIND_IDS, (list) => invalidRequest(`kind must be one of ${list.join(', ')}`));
    if (kind === 'k8s-node' && os !== 'linux') throw invalidRequest('a Kubernetes node is a Linux machine in this lab');
    if (endpoints.size >= BOUNDS.maxDevices) throw tooMany('devices', BOUNDS.maxDevices);
    const target = scopeId === undefined ? (kind === 'k8s-node' ? 'cluster' : 'ops') : scopeId;
    const scope = sc(target);
    if ((kind === 'k8s-node') !== (scope.kind === 'cluster')) throw new LabError('scope_kind_mismatch', 'a cluster node belongs to a cluster group and a workstation to an endpoint group', 409);
    deviceSeq += 1;
    const id = `dev-${deviceSeq}`;
    const signals = kind === 'k8s-node'
      ? [{ sensor: 'k8s-workloads', app: 'model-trainer', channel: 'k8s', namespace: 'booking', pod: `batch-${deviceSeq}-x7q`, detail: 'The node sensor attributed an AI training process to a pod on this node.' }]
      : os === 'linux'
        ? [{ sensor: 'local-llm-runtime', app: 'pico-runtime', channel: 'process', detail: 'Pico Runtime is listening on 127.0.0.1:11999.' }]
        : [{ sensor: 'network-fingerprint', app: 'lumen-chat', channel: 'network', detail: 'Traffic to chat.lumen.example matches the Lumen Chat network fingerprint.' }];
    endpoints.set(id, { id, name: n, host: `${slug(n)}-${deviceSeq}.lab.example`, os, kind, scopeId: scope.id, channel: kind === 'k8s-node' ? 'daemonset' : CHANNEL_OF[os], browserPlugin: kind === 'workstation', signals, artifacts: [], seeded: false, enrolled: false, enrolledAt: null, via: null });
    return id;
  }
  function createScope(name) {
    const n = validateName(name, 'group name');
    if (scopes.size >= BOUNDS.maxScopes) throw tooMany('rollout groups', BOUNDS.maxScopes);
    scopeSeq += 1;
    const id = `grp-${scopeSeq}`;
    scopes.set(id, { id, name: n, kind: 'endpoints', seeded: false, mode: 'audit', optedIn: false, auditRuns: 0, rules: { ...FLEET.starterPolicy }, namespaces: null });
    return id;
  }
  function moveEndpoint(id, scopeId) {
    const e = ep(id); const scope = sc(scopeId);
    if ((e.kind === 'k8s-node') !== (scope.kind === 'cluster')) throw new LabError('scope_kind_mismatch', 'a cluster node belongs to a cluster group and a workstation to an endpoint group', 409);
    const changed = e.scopeId !== scope.id;
    e.scopeId = scope.id;
    return { id: e.id, scopeId: scope.id, changed };
  }

  // ---- policy
  function setMode(scopeId, mode, optIn) {
    const scope = sc(scopeId);
    oneOf(mode, MODES, badMode);
    if (optIn !== undefined && typeof optIn !== 'boolean') throw invalidRequest('optIn must be true or false');
    if (scope.mode === mode) return { scopeId: scope.id, mode, changed: false, optedIn: scope.optedIn };
    if (mode === 'enforce') {
      if (optIn !== true) throw enforceNeedsOptIn();
      if (enrolledIn(scope.id).length === 0) throw scopeEmpty();
      if (scope.auditRuns === 0) throw enforceNeedsAuditFirst();
      if (scope.kind === 'cluster' && named(scope).length === 0) throw noNamedNamespace();
    }
    scope.mode = mode;
    scope.optedIn = mode === 'enforce';
    return { scopeId: scope.id, mode, changed: true, optedIn: scope.optedIn };
  }
  function setRule(scopeId, appId, action) {
    const scope = sc(scopeId);
    if (typeof appId !== 'string' || !appById(appId)) throw unknownApp();
    oneOf(action, ACTIONS, badAction);
    const changed = scope.rules[appId] !== action;
    scope.rules[appId] = action;
    return { scopeId: scope.id, appId, action, changed };
  }
  function setNamespace(scopeId, name, isNamed) {
    const scope = sc(scopeId);
    if (!scope.namespaces) throw badNamespace('only a cluster group has namespaces');
    if (typeof name !== 'string' || !NAMESPACE.test(name)) throw badNamespace('a namespace is a lowercase DNS label (letters, digits and dashes, up to 63 characters)');
    if (typeof isNamed !== 'boolean') throw invalidRequest('named must be true or false');
    if (!Object.hasOwn(scope.namespaces, name) && Object.keys(scope.namespaces).length >= BOUNDS.maxNamespaces) throw tooMany('namespaces', BOUNDS.maxNamespaces);
    const changed = scope.namespaces[name] !== isNamed;
    scope.namespaces[name] = isNamed;
    return { scopeId: scope.id, namespace: name, named: isNamed, changed };
  }

  // ---- discovery and evaluation
  function decisionFor(f) {
    const e = endpoints.get(f.endpointId); const scope = scopes.get(e.scopeId);
    const action = scope.rules[f.appId] ?? 'monitor';
    const { surface, reason } = surfaceFor(f, e, named(scope));
    return { mode: scope.mode, action, surface: surface ?? null, ...decide({ mode: scope.mode, action, surface, reason }) };
  }
  function findingRow(f, cast) {
    const e = endpoints.get(f.endpointId); const scope = scopes.get(e.scopeId); const app = appById(f.appId); const sensor = SENSORS.find((s) => s.id === f.sensor);
    const d = decisionFor(f);
    const o = OUTCOMES[d.outcome];
    return {
      id: f.id, endpointId: e.id, endpointName: label(e, 'name', cast), host: label(e, 'host', cast), os: e.os, scopeId: scope.id, scopeName: label(scope, 'name', cast),
      sensor: sensor.id, sensorName: sensor.name, appId: app.id, appName: app.name, appKind: app.kind, channel: f.channel,
      ...(f.namespace ? { namespace: f.namespace, pod: f.pod } : {}), detail: f.detail, firstSeenAtMs: f.firstSeenAtMs,
      mode: d.mode, action: d.action, surface: d.surface, surfaceName: d.surface ? SURFACES[d.surface].name : null,
      outcome: d.outcome, outcomeLabel: o.label, tone: o.tone, note: d.note, ...(d.reason ? { reason: d.reason } : {}),
    };
  }
  const artifactRow = (a, cast) => { const e = endpoints.get(a.endpointId); return { id: a.id, endpointId: e.id, endpointName: label(e, 'name', cast), type: a.type, name: a.name, path: a.path, flag: a.flag, firstSeenAtMs: a.firstSeenAtMs }; };
  const allFindings = (cast, scopeId) => [...found.values()].filter((f) => endpoints.get(f.endpointId).enrolled && (!scopeId || endpoints.get(f.endpointId).scopeId === scopeId)).map((f) => findingRow(f, cast));
  const allArtifacts = (cast, scopeId) => [...foundArtifacts.values()].filter((a) => endpoints.get(a.endpointId).enrolled && (!scopeId || endpoints.get(a.endpointId).scopeId === scopeId)).map((a) => artifactRow(a, cast));

  function summarize(rows, arts) {
    const bySensor = Object.fromEntries(SENSOR_IDS.map((id) => [id, 0]));
    const byOutcome = Object.fromEntries(Object.keys(OUTCOMES).map((id) => [id, 0]));
    const bySurface = {};
    for (const r of rows) { bySensor[r.sensor] += 1; byOutcome[r.outcome] += 1; if (r.surface) bySurface[r.surface] = (bySurface[r.surface] || 0) + 1; }
    const byType = Object.fromEntries(ARTIFACT_TYPES.map((t) => [t.id, 0]));
    for (const a of arts) byType[a.type] += 1;
    return { findings: rows.length, bySensor, byOutcome, bySurface, artifacts: arts.length, flaggedArtifacts: arts.filter((a) => a.flag).length, byType };
  }

  // Discovery plus evaluation, one run. Idempotent: what was already found is not found again. An empty fleet is an answer, not an error.
  function run({ scopeId, cast } = {}) {
    if (scopeId !== undefined) sc(scopeId);
    const targets = [...endpoints.values()].filter((e) => e.enrolled && (scopeId === undefined || e.scopeId === scopeId));
    if (targets.length === 0) {
      return { runNo: null, atMs: clock.ms, scopeId: scopeId ?? null, empty: true, reason: scopeId ? 'No endpoint of this group is enrolled yet, so no sensor is reporting.' : 'No endpoint is enrolled yet, so no sensor is reporting. Enroll an endpoint first.', newFindings: 0, newArtifacts: 0, endpoints: 0, findings: [], artifacts: [], summary: summarize([], []) };
    }
    runNo += 1;
    let newFindings = 0; let newArtifacts = 0;
    for (const e of targets) {
      for (const s of e.signals) {
        const id = `${e.id}:${s.sensor}:${s.app}`;
        if (!found.has(id)) { found.set(id, { id, endpointId: e.id, sensor: s.sensor, appId: s.app, channel: s.channel, namespace: s.namespace, pod: s.pod, detail: s.detail, firstSeenAtMs: clock.ms }); newFindings += 1; }
      }
      for (const a of e.artifacts) {
        const id = `${e.id}:${a.type}:${a.name.replace(/[^A-Za-z0-9_-]/g, '-')}`;
        if (!foundArtifacts.has(id)) { foundArtifacts.set(id, { id, endpointId: e.id, type: a.type, name: a.name, path: a.path, flag: a.flag, firstSeenAtMs: clock.ms }); newArtifacts += 1; }
      }
    }
    const touched = new Set(targets.map((e) => e.scopeId));
    for (const id of touched) { const scope = scopes.get(id); if (scope.mode === 'audit') scope.auditRuns += 1; }
    const rows = allFindings(cast, scopeId); const arts = allArtifacts(cast, scopeId);
    return { runNo, atMs: clock.ms, scopeId: scopeId ?? null, empty: false, newFindings, newArtifacts, endpoints: targets.length, findings: rows, artifacts: arts, summary: summarize(rows, arts) };
  }

  // ---- views
  const endpointView = (e, cast) => {
    const l = [...links.values()].filter((x) => x.deviceId === e.id).at(-1);
    return { id: e.id, name: label(e, 'name', cast), host: label(e, 'host', cast), os: e.os, kind: e.kind, scopeId: e.scopeId, channel: e.channel, browserPlugin: e.browserPlugin, seeded: e.seeded, enrolled: e.enrolled, enrolledAtMs: e.enrolledAt, via: e.via, link: l ? linkView(l) : null };
  };
  const scopeView = (s, cast) => ({
    id: s.id, name: label(s, 'name', cast), kind: s.kind, seeded: s.seeded, mode: s.mode, optedIn: s.optedIn, auditRuns: s.auditRuns,
    devices: [...endpoints.values()].filter((e) => e.scopeId === s.id).length, enrolled: enrolledIn(s.id).length,
    rules: Object.entries(s.rules).map(([appId, action]) => ({ appId, action })),
    namespaces: s.namespaces ? Object.entries(s.namespaces).map(([name, isNamed]) => ({ name, named: isNamed })) : null,
  });
  function view(cast) {
    const eps = [...endpoints.values()];
    return {
      clockMs: clock.ms,
      endpoints: eps.map((e) => endpointView(e, cast)),
      scopes: [...scopes.values()].map((s) => scopeView(s, cast)),
      counts: { devices: eps.length, enrolled: eps.filter((e) => e.enrolled).length, findings: allFindings(cast).length, artifacts: allArtifacts(cast).length },
    };
  }

  return {
    clock,
    advance(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0 || ms > BOUNDS.maxAdvanceMs) throw invalidRequest(`ms must be a number from 0 to ${BOUNDS.maxAdvanceMs}`);
      clock.ms += ms; return clock.ms;
    },
    issueLink, register, enrollChannel, addDevice, createScope, moveEndpoint, setMode, setRule, setNamespace, run,
    view, findings: allFindings, artifacts: allArtifacts, summarize,
    endpoint: (id, cast) => endpointView(ep(id), cast), scope: (id, cast) => scopeView(sc(id), cast),
    enrolledCount: () => [...endpoints.values()].filter((e) => e.enrolled).length,
  };
}

export const MODE_LIST = MODES;
export const ACTION_LIST = ACTIONS;
