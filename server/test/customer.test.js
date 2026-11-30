import test from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig, CAST_SHORT } from '../src/customer.js';
import { VERTICALS, DEFAULT_VERTICAL, CAST_KEYS, castFor } from '../src/cast.js';

test('the default vertical is airlines (AirGuard Airlines) and the four packs define the same cast keys', () => {
  assert.equal(DEFAULT_VERTICAL, 'airlines'); assert.equal(VERTICALS.airlines.cast.castBrand, 'AirGuard Airlines');
  assert.deepEqual(Object.keys(VERTICALS).sort(), ['airlines', 'finance', 'health', 'retail']);
  for (const v of Object.values(VERTICALS)) assert.deepEqual(Object.keys(v.cast).sort(), [...CAST_KEYS].sort(), v.id);
  assert.deepEqual(Object.keys(CAST_SHORT).sort(), ['app', 'brand', 'host', 'owner', 'task', 'teamA', 'teamB', 'teamC']);
});

test('customer config: bad fields fall back with a warning; markup, urls and control characters are refused; the host must be an identifier', () => {
  const r = validateConfig({ name: '<b>x</b>', vertical: 'nope', cast: { brand: 'Acme Air', host: 'Bad Host', teamA: 'a\u0007b', bogus: 'x' }, extra: 1 });
  assert.equal(r.config.name, 'Personal Agents LAB'); assert.equal(r.config.vertical, 'airlines');
  assert.equal(r.config.cast.castBrand, 'Acme Air'); assert.equal(r.config.cast.castHost, 'airguard'); assert.equal(r.config.cast.castTeamA, 'Flight operations');
  assert.ok(r.warnings.length >= 5);
  assert.equal(validateConfig(null).warnings.length, 1);
  assert.equal(validateConfig({ cast: { brand: 'http://evil.example' } }).config.cast.castBrand, 'AirGuard Airlines');
});

test('no retired or other-vertical brand leaks into an airline run (fleet, apps, policy, diagram, stories, talk track)', async () => {
  const { createSession } = await import('../src/engine.js'); const { buildStories } = await import('../src/stories.js'); const { buildTalkTrack } = await import('../src/talkTrack.js'); const { buildDiagram } = await import('../src/diagramData.js');
  const s = createSession(); for (const c of ['jamf', 'intune', 'daemonset']) s.enrollChannel(c);
  const cast = castFor('airlines');
  const text = JSON.stringify([s.view(cast), s.run({ cast }), buildStories(cast), buildTalkTrack(cast), buildDiagram(cast, 'personal-agents')]);
  for (const old of ['Meridian', 'Northwind', 'Fabrikam', 'Contoso', 'Harbor', 'Vellum', 'Skyline']) assert.equal(text.includes(old), false, old);
  assert.match(text, /AirGuard Airlines/);
});
