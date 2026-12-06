import test from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig, CAST_SHORT } from '../src/customer.js';
import { VERTICALS, DEFAULT_VERTICAL, CAST_KEYS, castFor } from '../src/cast.js';
import { AIRLINE, findRetiredNames } from '../src/brand/airlineBrand.js';
import { buildPack } from '../../scripts/build-content-pack.mjs';

test('the default vertical is airlines (shared brand) and the four packs define the same cast keys', () => {
  assert.equal(DEFAULT_VERTICAL, AIRLINE.vertical); assert.equal(VERTICALS.airlines.cast.castBrand, AIRLINE.name);
  assert.deepEqual(Object.keys(VERTICALS).sort(), ['airlines', 'finance', 'health', 'retail']);
  for (const v of Object.values(VERTICALS)) assert.deepEqual(Object.keys(v.cast).sort(), [...CAST_KEYS].sort(), v.id);
  assert.deepEqual(Object.keys(CAST_SHORT).sort(), ['app', 'brand', 'host', 'owner', 'task', 'teamA', 'teamB', 'teamC']);
});

test('customer config: bad fields fall back with a warning; markup, urls and control characters are refused; the host must be an identifier', () => {
  const r = validateConfig({ name: '<b>x</b>', vertical: 'nope', cast: { brand: 'Acme Air', host: 'Bad Host', teamA: 'a\u0007b', bogus: 'x' }, extra: 1 });
  assert.equal(r.config.name, 'Personal Agents LAB'); assert.equal(r.config.vertical, 'airlines');
  assert.equal(r.config.cast.castBrand, 'Acme Air'); assert.equal(r.config.cast.castHost, AIRLINE.host); assert.equal(r.config.cast.castTeamA, 'Flight operations');
  assert.ok(r.warnings.length >= 5);
  assert.equal(validateConfig(null).warnings.length, 1);
  assert.equal(validateConfig({ cast: { brand: 'http://evil.example' } }).config.cast.castBrand, AIRLINE.name);
  assert.equal(validateConfig({ vertical: 'unknown' }).config.cast.castBrand, AIRLINE.name);
});

test('no retired or other-vertical brand leaks into catalog, scenarios, trace, observability, diagram, stories or generated pack', async () => {
  const { APPS, ARTIFACT_TYPES, CHANNELS, MODES, ACTIONS, OUTCOMES, SENSORS, SURFACES } = await import('../src/fleet.js');
  const { createSession } = await import('../src/engine.js'); const { buildStories } = await import('../src/stories.js'); const { buildTalkTrack } = await import('../src/talkTrack.js'); const { buildDiagram } = await import('../src/diagramData.js');
  const { SCENARIOS, runScenario } = await import('../src/scenarios.js'); const { buildRunRecord, eventsFor, traceFor } = await import('../src/runObs.js');
  const s = createSession(); for (const c of ['jamf', 'intune', 'daemonset']) s.enrollChannel(c);
  const cast = castFor('airlines');
  const run = s.run({ cast });
  const events = eventsFor(run, { baseMs: Date.parse('2026-12-06T00:00:00.000Z') });
  const scenarios = SCENARIOS.map((sc) => runScenario(sc.id, cast));
  const record = await buildRunRecord({ id: 'brand-check', startedAt: '2026-12-06T00:00:00.000Z', endedAt: '2026-12-06T00:00:00.001Z', events }, { clock: () => Date.parse('2026-12-06T00:00:00.002Z') });
  const text = JSON.stringify([
    { sensors: SENSORS, artifactTypes: ARTIFACT_TYPES, channels: CHANNELS, modes: MODES, actions: ACTIONS, outcomes: OUTCOMES, surfaces: SURFACES, apps: APPS },
    s.view(cast), run, scenarios, traceFor(run, 'brand-check'), record,
    buildStories(cast), buildTalkTrack(cast), buildDiagram(cast, 'personal-agents'), buildPack(),
  ]);
  for (const old of ['Meridian', 'Northwind', 'Fabrikam', 'Contoso', 'Harbor', 'Vellum', 'Skyline']) assert.equal(text.includes(old), false, old);
  assert.deepEqual(findRetiredNames(text), []);
  assert.ok(text.includes(AIRLINE.name));
});
