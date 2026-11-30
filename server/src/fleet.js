// The lab's catalogs: the six discovery sensors, the artifact types, the enforcement surfaces, the modes and the actions (all named by the
// deck, labelled UNVERIFIED on the Limits page), plus the invented fleet (data/fleet.json). Pure data and small pure functions; no clock, no I/O
// beyond reading the one data file at load.
import fs from 'node:fs';
import { fillDeep } from './cast.js';

// (HERE is a variable on purpose: Vite rewrites a literal `new URL('./x', import.meta.url)` into an asset URL, which would break the web tests that load this module.)
const HERE = import.meta.url;
const FLEET_FILE = new URL('./data/fleet.json', HERE);

export const MODES = Object.freeze(['off', 'audit', 'enforce']);
export const ACTIONS = Object.freeze(['allow', 'warn', 'monitor', 'deny']);
export const OS_IDS = Object.freeze(['windows', 'macos', 'linux']);
export const KIND_IDS = Object.freeze(['workstation', 'k8s-node']);
// jamf, intune and the node-sensor daemon set are the zero-touch paths; a manual link is handed over by an administrator (a Linux workstation has no MDM here).
export const CHANNELS = Object.freeze(['jamf', 'intune', 'daemonset', 'manual']);
export const ZERO_TOUCH = Object.freeze(['jamf', 'intune', 'daemonset']);
export const FINDING_CHANNELS = Object.freeze(['network', 'process', 'browser', 'k8s']);

// The six sensors. `on` says which endpoint kind runs it.
export const SENSORS = Object.freeze([
  { id: 'network-fingerprint', name: 'Network behaviour fingerprinting', on: 'workstation', does: 'Attributes AI traffic to the AI service behind it, by process and domain signatures.' },
  { id: 'local-llm-runtime', name: 'Local LLM runtime', on: 'workstation', does: 'Finds a model runtime that is listening on the machine and the process that owns it, without using the network.' },
  { id: 'endpoint-inventory', name: 'Endpoint inventory', on: 'workstation', does: 'Finds installed AI apps, IDE extensions and processes, and whether an AI provider key is present (never its value).' },
  { id: 'mcp-server-discovery', name: 'MCP server discovery', on: 'workstation', does: 'Correlates agent configuration files, local-model probes and localhost MCP answers.' },
  { id: 'browser-activity', name: 'Browser activity', on: 'workstation', does: 'Sees AI site use, API calls, browser AI destinations, embedded AI extensions and consent grants.' },
  { id: 'k8s-workloads', name: 'Kubernetes workloads (node sensor)', on: 'k8s-node', does: 'A per-node sensor attributes a process, and a confirmed finding, to the pod that owns it.' },
]);
export const SENSOR_IDS = Object.freeze(SENSORS.map((s) => s.id));

export const ARTIFACT_TYPES = Object.freeze([
  { id: 'skill', name: 'Skills' },
  { id: 'plugin', name: 'Plugins' },
  { id: 'instruction-file', name: 'Instruction files' },
  { id: 'hook', name: 'Hooks' },
]);

// The four enforcement surfaces the deck names, as the five pieces the lab models (Windows has two).
export const SURFACES = Object.freeze({
  'windows-process-creation': { id: 'windows-process-creation', group: 'Windows', name: 'Windows: process creation', does: 'Stops the AI app from starting.' },
  'windows-network': { id: 'windows-network', group: 'Windows', name: 'Windows: network filtering', does: 'Filters the AI app\'s network traffic.' },
  'macos-network': { id: 'macos-network', group: 'macOS', name: 'macOS: system network extension', does: 'Applies policy to the AI app\'s network traffic.' },
  browser: { id: 'browser', group: 'Browsers', name: 'Browsers: request blocking', does: 'Blocks requests to a denied AI destination, including AI embedded in a workspace.' },
  'k8s-namespace': { id: 'k8s-namespace', group: 'Kubernetes', name: 'Kubernetes: named namespaces', does: 'Terminates an unauthorized process, only in a namespace that is explicitly named.' },
});

// Which surface can act on a finding, or why none can. Pure. The lab models only the surfaces the deck lists: nothing on Linux workstations,
// nothing on macOS except network traffic, a browser surface only where the browser plugin is, a cluster surface only in a named namespace.
export function surfaceFor(finding, endpoint, namedNamespaces = []) {
  const { channel } = finding;
  if (channel === 'k8s') {
    if (endpoint.kind !== 'k8s-node') return { surface: null, reason: 'not-a-node' };
    return namedNamespaces.includes(finding.namespace) ? { surface: 'k8s-namespace' } : { surface: null, reason: 'namespace-not-named' };
  }
  if (channel === 'browser') return endpoint.browserPlugin ? { surface: 'browser' } : { surface: null, reason: 'no-browser-plugin' };
  if (endpoint.os === 'linux') return { surface: null, reason: 'linux-no-surface' };
  if (endpoint.os === 'windows') return { surface: channel === 'network' ? 'windows-network' : 'windows-process-creation' };
  if (endpoint.os === 'macos') return channel === 'network' ? { surface: 'macos-network' } : { surface: null, reason: 'macos-network-only' };
  return { surface: null, reason: 'no-surface' };
}

export const REASONS = Object.freeze({
  'linux-no-surface': 'Linux workstations have no enforcement surface in this lab (the deck lists Windows, macOS, browsers and Kubernetes).',
  'macos-network-only': 'On macOS the lab models policy through the network extension only, and this finding is not network traffic.',
  'no-browser-plugin': 'The browser plugin is not installed on this endpoint, so there is no browser surface to block with.',
  'namespace-not-named': 'This namespace is not named for enforcement. Only explicitly named namespaces are enforced.',
  'not-a-node': 'A cluster finding needs a node sensor.',
  'no-surface': 'No enforcement surface is modeled for this finding.',
});

// What the engine concludes for one finding. Pure: no state, no clock.
//   off: nothing is evaluated. audit: the outcome is what WOULD happen. enforce: it happens.
export function decide({ mode, action, surface, reason }) {
  if (mode === 'off') return { outcome: 'not-evaluated', note: 'The group is off: no policy is evaluated.' };
  if (action === 'allow') return { outcome: 'allowed', note: 'Policy allows this app.' };
  if (action === 'monitor') return { outcome: 'recorded', note: 'Policy monitors this app: it is recorded, the user is not told, nothing is blocked.' };
  // A warning is delivered to the user through the same surface that would block: no surface, no warning (lab model, UNVERIFIED).
  if (action === 'warn') {
    if (!surface) return { outcome: 'not-enforceable', note: `No warning can be delivered. ${REASONS[reason] || REASONS['no-surface']}`, reason };
    return mode === 'audit'
      ? { outcome: 'would-warn', note: `Audit mode: ${SURFACES[surface].name} would warn the user. No warning is shown.` }
      : { outcome: 'warned', note: `${SURFACES[surface].name} shows the user a warning. The app is not blocked.` };
  }
  // deny
  if (!surface) return { outcome: 'not-enforceable', note: REASONS[reason] || REASONS['no-surface'], reason };
  return mode === 'audit'
    ? { outcome: 'would-block', note: `Audit mode: ${SURFACES[surface].name} would block this. Nothing is blocked.` }
    : { outcome: 'blocked', note: `${SURFACES[surface].name} blocked this.` };
}

export const OUTCOMES = Object.freeze({
  'not-evaluated': { label: 'Not evaluated', tone: 'neutral' },
  allowed: { label: 'Allowed', tone: 'neutral' },
  recorded: { label: 'Recorded', tone: 'info' },
  'would-warn': { label: 'Would warn', tone: 'warn' },
  warned: { label: 'Warned', tone: 'warn' },
  'would-block': { label: 'Would block', tone: 'warn' },
  blocked: { label: 'Blocked', tone: 'danger' },
  'not-enforceable': { label: 'Not enforceable', tone: 'info' },
});

// ---- the data file
function validateFleet(d) {
  const problems = [];
  const apps = new Set(d.apps.map((a) => a.id));
  const scopes = new Set(d.scopes.map((s) => s.id));
  const seen = new Set();
  for (const e of d.endpoints) {
    if (seen.has(e.id)) problems.push(`duplicate endpoint ${e.id}`);
    seen.add(e.id);
    if (!scopes.has(e.scope)) problems.push(`${e.id}: unknown scope ${e.scope}`);
    if (!OS_IDS.includes(e.os)) problems.push(`${e.id}: bad os`);
    if (!KIND_IDS.includes(e.kind)) problems.push(`${e.id}: bad kind`);
    if (e.channel !== null && !CHANNELS.includes(e.channel)) problems.push(`${e.id}: bad channel`);
    if (!/\.example$/.test(e.host.replace(/\{\{\w+\}\}/g, 'x'))) problems.push(`${e.id}: host is not .example`);
    for (const s of e.signals) {
      const sensor = SENSORS.find((x) => x.id === s.sensor);
      if (!sensor) problems.push(`${e.id}: unknown sensor ${s.sensor}`);
      else if (sensor.on !== e.kind) problems.push(`${e.id}: sensor ${s.sensor} does not run on a ${e.kind}`);
      if (!apps.has(s.app)) problems.push(`${e.id}: unknown app ${s.app}`);
      if (!FINDING_CHANNELS.includes(s.channel)) problems.push(`${e.id}: bad finding channel ${s.channel}`);
    }
    for (const a of e.artifacts) if (!ARTIFACT_TYPES.some((t) => t.id === a.type)) problems.push(`${e.id}: bad artifact type ${a.type}`);
  }
  for (const [app, action] of Object.entries(d.starterPolicy)) {
    if (!apps.has(app)) problems.push(`starter policy names unknown app ${app}`);
    if (!ACTIONS.includes(action)) problems.push(`starter policy: bad action ${action}`);
  }
  return problems;
}
export const fleetProblems = (d) => validateFleet(d);
function loadFleet() {
  const d = JSON.parse(fs.readFileSync(FLEET_FILE, 'utf8'));
  const problems = validateFleet(d);
  if (problems.length) throw new Error(`fleet.json: ${problems.join('; ')}`);
  return d;
}
export const FLEET = Object.freeze(loadFleet());
export const APPS = Object.freeze(FLEET.apps);
export const appById = (id) => APPS.find((a) => a.id === id) || null;
// The seeded fleet with the vertical's words filled in (names and hosts).
export const fleetFor = (cast) => fillDeep(FLEET, cast);
