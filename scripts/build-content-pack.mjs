// Builds content-pack.json for the Learning Hub from the story data, so the pack cannot drift from the lab.
//   node scripts/build-content-pack.mjs        (writes content-pack.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERTICALS, DEFAULT_VERTICAL, fillDeep } from '../server/src/cast.js';
import { STORIES } from '../server/src/stories.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

export function buildPack() {
  const cast = VERTICALS[DEFAULT_VERTICAL].cast;
  const stories = STORIES.map(({ file, ...s }) => ({ file, ...fillDeep(s, cast) }));
  const terms = {
    'six-sensors-report': ['discovery-sensors'], 'artifacts-scanned': ['artifact-scanning'], 'starts-in-audit': ['audit-mode', 'unverified-model'], 'enforce-is-opt-in-after-audit': ['audit-mode', 'unverified-model'],
    'blocks-on-each-surface': ['enforcement-surfaces', 'unverified-model'], 'unnamed-namespace-is-not-terminated': ['enforcement-surfaces'], 'zero-touch-onboarding': ['zero-touch-onboarding'],
    'off-evaluates-nothing': ['audit-mode', 'unverified-model'], 'scoped-rollout': ['audit-mode'], 'nothing-enrolled-is-empty': ['discovery-sensors'],
  };
  return {
    schema: 'demo-content-pack/1',
    id: 'personal-agents-lab',
    title: 'Personal Agents LAB',
    version,
    demo: { id: 'personal-agents-lab', name: 'Personal Agents LAB', catalog: 'D000', baseUrl: 'http://localhost:7850', doctor: '/api/health', tags: ['personal-agents', 'endpoint', 'discovery', 'enforcement', 'simulated', 'mock-only'] },
    glossary: [
      { id: 'discovery-sensors', term: 'Discovery sensors', definition: 'Six sensors find AI on managed endpoints and workloads: network behaviour fingerprinting, a local LLM runtime sensor, endpoint inventory, MCP server discovery, browser activity and a Kubernetes node sensor (Ping 2026-11-23 release deck, UNVERIFIED on our tenant). The fleet and the findings in the lab are invented.', aliases: ['six sensors'] },
      { id: 'artifact-scanning', term: 'Artifact scanning', definition: 'Discovery also covers skills, plugins, instruction files and hooks (deck claim, UNVERIFIED). What the lab flags in them is invented, and no enforcement on artifacts is claimed.', aliases: ['skills plugins hooks'] },
      { id: 'audit-mode', term: 'Off, audit and enforce', definition: 'Enforcement is opt-in and begins in audit mode, with modes off, audit and enforce and actions warn, allow, monitor and deny (deck claim, UNVERIFIED). In the lab audit predicts and blocks nothing, and the audit-first gate is the lab\'s own rule.', aliases: ['modes', 'actions'] },
      { id: 'enforcement-surfaces', term: 'Enforcement surfaces', definition: 'Windows (process creation and network filtering), macOS (a system network extension), browsers (request blocking) and Kubernetes (terminating a process only in explicitly named namespaces) (deck claim, UNVERIFIED). What each cannot reach is shown as Not enforceable with the reason.', aliases: ['surfaces'] },
      { id: 'zero-touch-onboarding', term: 'Zero-touch onboarding', definition: 'Jamf or Intune supplies a one-time onboarding link and the agent registers at startup (deck claim, UNVERIFIED). The link lifetime and single use shown in the lab are its own choice.', aliases: ['one-time link'] },
      { id: 'unverified-model', term: 'UNVERIFIED (lab model)', definition: 'Anything the deck does not say is the lab\'s own model and is labelled UNVERIFIED: the fleet and apps, how a verdict is composed, the enforce gates, what off does, the link lifetime and the starter policy.', aliases: ['lab model'] },
    ],
    sources: [],
    cards: [
      ...stories.map((s) => ({ id: `try-${s.scenario}`, label: `${s.id}: ${s.title}`, description: s.control, group: 'try-it', action: { type: 'route', href: `/#scenarios/${s.scenario}` }, terms: terms[s.scenario], story: s.id })),
      { id: 'concept-limits', label: 'What is a Ping claim and what is the lab\'s model', description: 'The deck claims (UNVERIFIED on our tenant), the lab\'s own model, and why Real mode needs the owner\'s Endpoint Controller.', group: 'concept', action: { type: 'route', href: '/#limits' }, terms: ['unverified-model'] },
      { id: 'ref-doctor', label: 'Doctor and health', description: 'Preflight checks and the demo-health/1 endpoint.', group: 'setup', action: { type: 'route', href: '/api/health' } },
    ],
    diagrams: [{ id: 'personal-agents', label: 'Personal Agents: discover on the endpoint, audit first, enforce by group', href: '/#diagram', mode: 'mock' }],
    stories: stories.map((s) => ({ id: s.id, title: s.title, say: s.control, file: `server/src/data/stories/${s.file}` })),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(path.join(ROOT, 'content-pack.json'), `${JSON.stringify(buildPack(), null, 2)}\n`);
}
