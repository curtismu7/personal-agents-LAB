// The lab's doctor checks: synchronous, no network, no secret. Used by `npm run doctor` and (refreshed in the background) GET /api/health.
// Every scenario is one check: the same run the tests make, with its expected result.
import fs from 'node:fs';
import { BANNER } from './banner.js';
import { nodeCheck } from './doctor.js';
import { checkDiagramPin, DIAGRAM_PIN_FILE } from './pin.js';
import { assertBindAllowed, bindHost, resolvePort } from './safety.js';
import { SCENARIOS, runScenario } from './scenarios.js';
import { STORIES, scanStories } from './stories.js';
import { loadTalkTrack } from './talkTrack.js';
import { DIAGRAM_NAMES, diagramProblems, rawDiagram } from './diagramData.js';
import { createSession } from './engine.js';
import { FLEET, SENSORS, SURFACES, fleetProblems } from './fleet.js';
import { LabError } from './errors.js';

const attempt = (id, fn) => {
  try { const r = fn(); return { id, level: r.ok ? 'pass' : 'fail', detail: r.detail }; } catch (e) { return { id, level: 'fail', detail: String(e.message).slice(0, 160) }; }
};
const refuses = (fn, code) => { try { fn(); return false; } catch (e) { return e instanceof LabError && e.code === code; } };

export function runChecks(env = process.env) {
  const checks = [nodeCheck(26)];
  checks.push(attempt('banner', () => ({ ok: /UNVERIFIED/.test(BANNER) && /SIMULATED/.test(BANNER) && /no Endpoint Controller/.test(BANNER), detail: 'the banner says what is simulated, that there is no Endpoint Controller, and that the rest is UNVERIFIED' })));
  checks.push(attempt('bind', () => { const h = assertBindAllowed(bindHost(env), env); resolvePort(env); return { ok: true, detail: `binds ${h} (loopback unless PAL_BIND is set on purpose)` }; }));
  checks.push(fs.existsSync(DIAGRAM_PIN_FILE)
    ? attempt('diagram-pin', () => { const p = checkDiagramPin(); return { ok: p.length === 0, detail: p.length ? p.join('; ') : 'the diagram data file matches its pin' }; })
    : { id: 'diagram-pin', level: 'info', detail: 'pin file not shipped in this build; the repo tests check it' });
  checks.push(attempt('fleet', () => {
    const bad = fleetProblems(FLEET);
    return { ok: bad.length === 0 && SENSORS.length === 6 && Object.keys(SURFACES).length === 5, detail: bad.length ? bad.slice(0, 3).join('; ') : `${FLEET.endpoints.length} invented devices, 6 sensors, ${Object.keys(SURFACES).length} enforcement surfaces; every host is .example` };
  }));
  checks.push(attempt('refusals', () => {
    const s = createSession();
    return {
      ok: refuses(() => s.setMode('ops', 'enforce'), 'enforce_needs_opt_in') && refuses(() => s.setMode('ops', 'enforce', true), 'scope_empty') && refuses(() => s.setMode('ops', 'loud'), 'bad_mode')
        && refuses(() => s.register('MOCK-ONB-0000000000'), 'link_unknown') && refuses(() => s.setRule('ops', 'lumen-chat', 'obliterate'), 'bad_action') && refuses(() => s.addDevice({ name: 'a\u0007b', os: 'windows', kind: 'workstation' }), 'bad_name'),
      detail: 'enforce without an opt-in, with nothing enrolled, an unknown mode, link and action and a control character in a name are each refused with a named code',
    };
  }));
  // Stories are data with {{cast}} tokens (rule 10): every token is defined by every vertical pack, every story names a real scenario and has a talk-track section.
  checks.push(attempt('stories', () => {
    const talk = loadTalkTrack();
    const scan = scanStories(STORIES, undefined, Object.fromEntries(talk.map((t) => [`talk-track ${t.id}`, t])));
    const sections = new Set(talk.map((t) => t.id));
    const lonely = STORIES.filter((st) => !SCENARIOS.some((sc) => sc.id === st.scenario) || !sections.has(st.id)).map((st) => `${st.id}: no scenario or no talk-track section`);
    const bad = [...scan.missing, ...lonely];
    return { ok: bad.length === 0 && STORIES.length === SCENARIOS.length, detail: bad.length ? bad.slice(0, 3).join('; ') : `${scan.stories} stories and the talk track use only tokens every vertical pack defines (${scan.tokens.length} tokens)` };
  }));
  // Rule 17: the diagram is diagram-studio/1 data, loaded by name and checked with the studio's own validator.
  checks.push(attempt('diagram', () => {
    const bad = DIAGRAM_NAMES.filter((n) => !rawDiagram(n) || diagramProblems(rawDiagram(n)).length > 0);
    return { ok: bad.length === 0, detail: bad.length ? `invalid or missing: ${bad.join(', ')}` : `${DIAGRAM_NAMES.join(', ')} loads by name and passes the diagram-studio/1 checks` };
  }));
  for (const sc of SCENARIOS) {
    checks.push(attempt(`scenario:${sc.id}`, () => {
      const r = runScenario(sc.id);
      const failed = r.checks.filter((c) => !c.pass);
      return { ok: r.ok, detail: r.ok ? `${r.checks.length} expected results hold` : `failed: ${failed.map((c) => c.path).join(', ')}` };
    }));
  }
  return checks;
}
