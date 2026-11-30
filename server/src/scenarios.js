// Scenarios as DATA. Each has a list of steps and `expect`: hand-written checks over the result, `{ path, op, value }` or `{ path, op, than: <path> }`,
// where a path is dot-separated from { steps, final }. The expected numbers were counted by hand from data/fleet.json and the starter policy, not
// computed by the engine at run time. Every number here is the lab's model (an invented fleet), UNVERIFIED against the product.
// Step kinds: enroll { channel } | enrollAll | issue { device, as } | register { link | token } | advance { ms } | run { scope? } | mode { scope, mode, optIn? }
//             | rule { scope, app, action } | namespace { scope, name, named } | addDevice { name, os, kind }
import { createSession } from './engine.js';
import { castFor } from './cast.js';

const ALL = { do: 'enrollAll' };
const byId = (id) => `final.byId.${id}`;

export const SCENARIOS = [
  {
    id: 'six-sensors-report',
    title: 'All six sensors report',
    story: 'Enroll the fleet and run once. Network fingerprinting, the local runtime sensor, endpoint inventory, MCP discovery and browser activity report from the workstations, and the node sensor reports from the cluster. Every finding names its endpoint.',
    steps: [{ do: 'enroll', channel: 'jamf' }, { do: 'enroll', channel: 'intune' }, { do: 'enroll', channel: 'daemonset' }, { do: 'issue', device: 'dev-box-01', as: 'a' }, { do: 'register', link: 'a' }, { do: 'run' }],
    expect: [
      { path: 'steps.0.count', op: 'eq', value: 4 },
      { path: 'steps.1.count', op: 'eq', value: 4 },
      { path: 'steps.2.count', op: 'eq', value: 3 },
      { path: 'steps.5.empty', op: 'eq', value: false },
      { path: 'steps.5.endpoints', op: 'eq', value: 12 },
      { path: 'final.summary.findings', op: 'eq', value: 20 },
      { path: 'final.summary.bySensor.network-fingerprint', op: 'eq', value: 5 },
      { path: 'final.summary.bySensor.local-llm-runtime', op: 'eq', value: 3 },
      { path: 'final.summary.bySensor.endpoint-inventory', op: 'eq', value: 3 },
      { path: 'final.summary.bySensor.mcp-server-discovery', op: 'eq', value: 2 },
      { path: 'final.summary.bySensor.browser-activity', op: 'eq', value: 4 },
      { path: 'final.summary.bySensor.k8s-workloads', op: 'eq', value: 3 },
      { path: byId('node-prod-a1:k8s-workloads:model-trainer') + '.pod', op: 'eq', value: 'trainer-7f9c-xk2lp' },
    ],
  },
  {
    id: 'artifacts-scanned',
    title: 'Skills, plugins, instruction files and hooks are scanned',
    story: 'Artifact scanning is part of discovery. One run lists artifacts of all four kinds, and some are flagged with a plain reason (a hook that runs a shell command on every prompt, an instruction file that tells the agent to skip confirmations). Artifacts are found and flagged, not enforced.',
    steps: [ALL, { do: 'run' }],
    expect: [
      { path: 'final.summary.artifacts', op: 'eq', value: 7 },
      { path: 'final.summary.flaggedArtifacts', op: 'eq', value: 5 },
      { path: 'final.summary.byType.skill', op: 'eq', value: 2 },
      { path: 'final.summary.byType.plugin', op: 'eq', value: 2 },
      { path: 'final.summary.byType.instruction-file', op: 'eq', value: 1 },
      { path: 'final.summary.byType.hook', op: 'eq', value: 2 },
      { path: 'final.artifactsById.dev-box-01:instruction-file:AGENTS-md.flag', op: 'eq', value: 'Tells the agent to skip confirmation prompts.' },
    ],
  },
  {
    id: 'starts-in-audit',
    title: 'Everything starts in audit mode: it shows what would happen and blocks nothing',
    story: 'Nothing was switched on, and every group is in audit. The run lists what the starter policy would warn about (5) and would block (3), records the rest, and names six findings no surface can reach (a warning or a block cannot be delivered to them). Nothing is blocked.',
    steps: [ALL, { do: 'run' }],
    expect: [
      { path: 'final.scopes.ops.mode', op: 'eq', value: 'audit' },
      { path: 'final.scopes.crew.mode', op: 'eq', value: 'audit' },
      { path: 'final.scopes.fin.mode', op: 'eq', value: 'audit' },
      { path: 'final.scopes.cluster.mode', op: 'eq', value: 'audit' },
      { path: 'final.summary.byOutcome.blocked', op: 'eq', value: 0 },
      { path: 'final.summary.byOutcome.would-block', op: 'eq', value: 3 },
      { path: 'final.summary.byOutcome.would-warn', op: 'eq', value: 5 },
      { path: 'final.summary.byOutcome.recorded', op: 'eq', value: 6 },
      { path: 'final.summary.byOutcome.not-enforceable', op: 'eq', value: 6 },
      { path: byId('ops-desk-01:endpoint-inventory:taskpilot') + '.outcome', op: 'eq', value: 'would-block' },
    ],
  },
  {
    id: 'enforce-is-opt-in-after-audit',
    title: 'Enforcement is opt-in, and only after an audit run',
    story: 'Switching a group to enforce is refused until it opts in, and refused again until a run has evaluated it in audit. After both, the same deny rule that said "would block" now blocks at the Windows process-creation surface. Asking for the same mode twice changes nothing.',
    steps: [ALL, { do: 'mode', scope: 'ops', mode: 'enforce' }, { do: 'mode', scope: 'ops', mode: 'enforce', optIn: true }, { do: 'run' }, { do: 'mode', scope: 'ops', mode: 'enforce', optIn: true }, { do: 'mode', scope: 'ops', mode: 'enforce', optIn: true }],
    expect: [
      { path: 'steps.1.error', op: 'eq', value: 'enforce_needs_opt_in' },
      { path: 'steps.2.error', op: 'eq', value: 'enforce_needs_audit_first' },
      { path: 'steps.4.changed', op: 'eq', value: true },
      { path: 'steps.5.changed', op: 'eq', value: false },
      { path: 'final.scopes.ops.mode', op: 'eq', value: 'enforce' },
      { path: byId('ops-desk-01:endpoint-inventory:taskpilot') + '.outcome', op: 'eq', value: 'blocked' },
      { path: byId('ops-desk-01:endpoint-inventory:taskpilot') + '.surface', op: 'eq', value: 'windows-process-creation' },
    ],
  },
  {
    id: 'blocks-on-each-surface',
    title: 'Each enforcement surface blocks what it can, and says what it cannot',
    story: 'Deny rules are set and every group is switched to enforce. Windows blocks at process creation and at the network; macOS blocks network traffic through the network extension; the browser plugin blocks a request; the cluster terminates a process only in the namespace that is named. A macOS finding that is not network traffic, a Linux workstation, a browser with no plugin and an unnamed namespace are "Not enforceable", with the reason.',
    steps: [
      ALL, { do: 'run' },
      { do: 'rule', scope: 'ops', app: 'lumen-chat', action: 'deny' }, { do: 'rule', scope: 'ops', app: 'chathub', action: 'deny' }, { do: 'rule', scope: 'crew', app: 'lumen-chat', action: 'deny' },
      { do: 'namespace', scope: 'cluster', name: 'ml-sandbox', named: true },
      { do: 'mode', scope: 'ops', mode: 'enforce', optIn: true }, { do: 'mode', scope: 'crew', mode: 'enforce', optIn: true }, { do: 'mode', scope: 'fin', mode: 'enforce', optIn: true }, { do: 'mode', scope: 'cluster', mode: 'enforce', optIn: true },
    ],
    expect: [
      { path: 'steps.9.changed', op: 'eq', value: true },
      { path: byId('ops-desk-01:network-fingerprint:lumen-chat') + '.surface', op: 'eq', value: 'windows-network' },
      { path: byId('ops-desk-01:network-fingerprint:lumen-chat') + '.outcome', op: 'eq', value: 'blocked' },
      { path: byId('ops-desk-01:endpoint-inventory:taskpilot') + '.surface', op: 'eq', value: 'windows-process-creation' },
      { path: byId('ops-desk-01:browser-activity:chathub') + '.surface', op: 'eq', value: 'browser' },
      { path: byId('ops-desk-01:browser-activity:chathub') + '.outcome', op: 'eq', value: 'blocked' },
      { path: byId('crew-lap-01:network-fingerprint:lumen-chat') + '.surface', op: 'eq', value: 'macos-network' },
      { path: byId('crew-lap-01:browser-activity:quillsheet') + '.outcome', op: 'eq', value: 'blocked' },
      { path: byId('node-prod-a1:k8s-workloads:model-trainer') + '.surface', op: 'eq', value: 'k8s-namespace' },
      { path: byId('node-prod-a1:k8s-workloads:model-trainer') + '.outcome', op: 'eq', value: 'blocked' },
      { path: byId('crew-lap-03:endpoint-inventory:lumen-chat') + '.outcome', op: 'eq', value: 'not-enforceable' },
      { path: byId('crew-lap-03:endpoint-inventory:lumen-chat') + '.reason', op: 'eq', value: 'macos-network-only' },
      { path: byId('dev-box-01:network-fingerprint:lumen-chat') + '.reason', op: 'eq', value: 'linux-no-surface' },
      { path: byId('ops-desk-03:browser-activity:chathub') + '.reason', op: 'eq', value: 'no-browser-plugin' },
      { path: byId('node-prod-a2:k8s-workloads:model-trainer') + '.reason', op: 'eq', value: 'namespace-not-named' },
      { path: 'final.summary.bySurface.k8s-namespace', op: 'eq', value: 1 },
    ],
  },
  {
    id: 'unnamed-namespace-is-not-terminated',
    title: 'The cluster enforces only in namespaces that are named',
    story: 'A cluster group cannot be switched to enforce until at least one namespace is named. Once ml-sandbox is named, the training process there is terminated, while the same job in the unnamed booking namespace is only reported.',
    steps: [{ do: 'enroll', channel: 'daemonset' }, { do: 'run' }, { do: 'mode', scope: 'cluster', mode: 'enforce', optIn: true }, { do: 'namespace', scope: 'cluster', name: 'ml-sandbox', named: true }, { do: 'mode', scope: 'cluster', mode: 'enforce', optIn: true }],
    expect: [
      { path: 'steps.2.error', op: 'eq', value: 'no_named_namespace' },
      { path: 'steps.4.changed', op: 'eq', value: true },
      { path: byId('node-prod-a1:k8s-workloads:model-trainer') + '.outcome', op: 'eq', value: 'blocked' },
      { path: byId('node-prod-a2:k8s-workloads:model-trainer') + '.outcome', op: 'eq', value: 'not-enforceable' },
      { path: byId('node-prod-a2:k8s-workloads:model-trainer') + '.reason', op: 'eq', value: 'namespace-not-named' },
      { path: byId('node-stage-b1:k8s-workloads:pico-runtime') + '.outcome', op: 'eq', value: 'recorded' },
    ],
  },
  {
    id: 'zero-touch-onboarding',
    title: 'Zero-touch onboarding: a one-time link, and the agent registers at startup',
    story: 'The device manager issues a one-time link for a laptop. Asking again returns the same link. The agent starts and registers with it, and the laptop joins its group in audit mode. The link cannot be used twice; an old link expires on the lab clock; an unknown link is refused; a device with no zero-touch path is not pushed to.',
    steps: [
      { do: 'issue', device: 'crew-lap-01', as: 'a' }, { do: 'issue', device: 'crew-lap-01', as: 'again' }, { do: 'register', link: 'a' }, { do: 'register', link: 'a' },
      { do: 'issue', device: 'ops-desk-01', as: 'b' }, { do: 'advance', ms: 900000 }, { do: 'register', link: 'b' }, { do: 'issue', device: 'ops-desk-01', as: 'c' }, { do: 'register', link: 'c' },
      { do: 'register', token: 'MOCK-ONB-0000000000' }, { do: 'enroll', channel: 'manual' },
    ],
    expect: [
      { path: 'steps.0.state', op: 'eq', value: 'issued' },
      { path: 'steps.0.channel', op: 'eq', value: 'jamf' },
      { path: 'steps.1.reused', op: 'eq', value: true },
      { path: 'steps.2.mode', op: 'eq', value: 'audit' },
      { path: 'steps.3.error', op: 'eq', value: 'link_used' },
      { path: 'steps.6.error', op: 'eq', value: 'link_expired' },
      { path: 'steps.7.reused', op: 'eq', value: false },
      { path: 'steps.8.channel', op: 'eq', value: 'intune' },
      { path: 'steps.9.error', op: 'eq', value: 'link_unknown' },
      { path: 'steps.10.error', op: 'eq', value: 'no_zero_touch_path' },
      { path: 'final.enrolled', op: 'eq', value: 2 },
    ],
  },
  {
    id: 'off-evaluates-nothing',
    title: 'Off evaluates no policy',
    story: 'A group set to off still shows what the sensors saw, but its findings read "Not evaluated": no warning, no audit result, no block. The other groups keep their audit results.',
    steps: [ALL, { do: 'mode', scope: 'ops', mode: 'off' }, { do: 'run' }],
    expect: [
      { path: 'steps.1.changed', op: 'eq', value: true },
      { path: byId('ops-desk-01:endpoint-inventory:taskpilot') + '.outcome', op: 'eq', value: 'not-evaluated' },
      { path: byId('ops-desk-02:local-llm-runtime:pico-runtime') + '.outcome', op: 'eq', value: 'not-evaluated' },
      { path: byId('crew-lap-01:browser-activity:quillsheet') + '.outcome', op: 'eq', value: 'would-block' },
      { path: 'final.summary.byOutcome.not-evaluated', op: 'eq', value: 9 },
    ],
  },
  {
    id: 'scoped-rollout',
    title: 'A scoped rollout: one group enforces, the others stay in audit',
    story: 'Only the group that opted in switches to enforce. Its deny rule blocks; the same deny rule in the other groups still only says "would block".',
    steps: [ALL, { do: 'run' }, { do: 'mode', scope: 'crew', mode: 'enforce', optIn: true }],
    expect: [
      { path: 'final.scopes.crew.mode', op: 'eq', value: 'enforce' },
      { path: 'final.scopes.ops.mode', op: 'eq', value: 'audit' },
      { path: 'final.scopes.fin.mode', op: 'eq', value: 'audit' },
      { path: byId('crew-lap-01:browser-activity:quillsheet') + '.outcome', op: 'eq', value: 'blocked' },
      { path: byId('fin-desk-01:network-fingerprint:taskpilot') + '.outcome', op: 'eq', value: 'would-block' },
      { path: byId('ops-desk-01:endpoint-inventory:taskpilot') + '.outcome', op: 'eq', value: 'would-block' },
      { path: 'final.summary.byOutcome.blocked', op: 'eq', value: 1 },
    ],
  },
  {
    id: 'nothing-enrolled-is-empty',
    title: 'Nothing enrolled: an honest empty answer',
    story: 'Before any endpoint is enrolled, no sensor is reporting. A run says so plainly and lists nothing, and a group with no enrolled endpoint cannot be switched to enforce.',
    steps: [{ do: 'run' }, { do: 'mode', scope: 'ops', mode: 'enforce', optIn: true }, { do: 'run' }],
    expect: [
      { path: 'steps.0.empty', op: 'eq', value: true },
      { path: 'steps.0.findings.length', op: 'eq', value: 0 },
      { path: 'steps.1.error', op: 'eq', value: 'scope_empty' },
      { path: 'steps.2.empty', op: 'eq', value: true },
      { path: 'final.summary.findings', op: 'eq', value: 0 },
      { path: 'final.enrolled', op: 'eq', value: 0 },
    ],
  },
];

export const findScenario = (id) => SCENARIOS.find((s) => s.id === id) || null;

function getPath(obj, p) {
  let cur = obj;
  for (const part of p.split('.')) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[part];
  }
  return cur;
}
const OPS = {
  eq: (a, b) => a === b,
  gte: (a, b) => typeof a === 'number' && typeof b === 'number' && a >= b,
  lt: (a, b) => typeof a === 'number' && typeof b === 'number' && a < b,
};

export function evaluate(expect, result) {
  return expect.map((e) => {
    const actual = getPath(result, e.path);
    const wanted = e.than !== undefined ? getPath(result, e.than) : e.value;
    return { ...e, actual, wanted, pass: actual !== undefined && OPS[e.op](actual, wanted) };
  });
}

// The engine call behind one step. A refusal is DATA ({ ok: false, error }), because the scenarios teach the refusals.
function doStep(s, st, vars, cast) {
  switch (st.do) {
    case 'enroll': return s.enrollChannel(st.channel);
    case 'enrollAll': {
      for (const c of ['jamf', 'intune', 'daemonset']) s.enrollChannel(c);
      s.register(s.issueLink('dev-box-01').token);
      return { count: s.enrolledCount() };
    }
    case 'issue': { const l = s.issueLink(st.device); vars[st.as] = l.token; return l; }
    case 'register': return s.register(st.token ?? vars[st.link]);
    case 'advance': return { clockMs: s.advance(st.ms) };
    case 'run': return s.run({ scopeId: st.scope, cast });
    case 'mode': return s.setMode(st.scope, st.mode, st.optIn);
    case 'rule': return s.setRule(st.scope, st.app, st.action);
    case 'namespace': return s.setNamespace(st.scope, st.name, st.named);
    case 'addDevice': return { id: s.addDevice(st) };
    default: throw new Error(`unknown step kind: ${st.do}`);
  }
}

export function play(sc, cast = castFor('airlines')) {
  const s = createSession();
  const vars = {};
  const steps = [];
  for (const st of sc.steps) {
    try { steps.push({ ok: true, ...doStep(s, st, vars, cast) }); } catch (e) {
      if (!e?.code) throw e;
      steps.push({ ok: false, error: e.code, message: e.message });
    }
  }
  const findings = s.findings(cast);
  const artifacts = s.artifacts(cast);
  const v = s.view(cast);
  const final = {
    findings, artifacts, summary: s.summarize(findings, artifacts), enrolled: v.counts.enrolled, clockMs: v.clockMs,
    byId: Object.fromEntries(findings.map((f) => [f.id, f])), artifactsById: Object.fromEntries(artifacts.map((a) => [a.id, a])),
    scopes: Object.fromEntries(v.scopes.map((x) => [x.id, x])),
  };
  return { steps, final, session: s };
}

export function runScenario(id, cast) {
  const sc = findScenario(id);
  if (!sc) return null;
  const { session, ...result } = play(sc, cast);
  const checks = evaluate(sc.expect, result);
  return { id: sc.id, title: sc.title, story: sc.story, ok: checks.every((c) => c.pass), checks, result: { steps: result.steps, final: { summary: result.final.summary, enrolled: result.final.enrolled, scopes: result.final.scopes, findings: result.final.findings, artifacts: result.final.artifacts } } };
}

// The list for the UI and GET /api/scenarios: the data, without results.
export const describeScenarios = () => SCENARIOS.map(({ id, title, story, steps, expect }) => ({ id, title, story, steps, expect }));
