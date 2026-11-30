import test from 'node:test';
import assert from 'node:assert/strict';
import { STORIES, scanStories, buildStories } from '../src/stories.js';
import { SCENARIOS } from '../src/scenarios.js';
import { loadTalkTrack, buildTalkTrack } from '../src/talkTrack.js';
import { VERTICALS, castFor, fill, unfilled } from '../src/cast.js';
import { startLab } from './helpers.js';

test('ten stories, one per scenario, each with goal, obstacle and control, each with a talk-track section', () => {
  assert.equal(STORIES.length, 10);
  const talk = new Set(loadTalkTrack().map((t) => t.id));
  for (const st of STORIES) {
    assert.ok(SCENARIOS.some((s) => s.id === st.scenario), st.id); assert.ok(talk.has(st.id), `${st.id} has a talk-track section`);
    for (const f of ['title', 'goal', 'obstacle', 'control']) assert.ok(st[f] && st[f].length > 10, `${st.id}.${f}`);
  }
  assert.deepEqual(STORIES.map((s) => s.scenario).sort(), SCENARIOS.map((s) => s.id).sort());
});

test('a token a story or the talk track uses and a pack does not define fails the scan (and none is undefined today)', () => {
  const talk = loadTalkTrack();
  assert.deepEqual(scanStories(STORIES, undefined, Object.fromEntries(talk.map((t) => [t.id, t]))).missing, []);
  const bad = scanStories([{ id: 'S99', goal: 'uses {{castNothing}}' }]);
  assert.match(bad.missing.join(), /S99 uses \{\{castNothing\}\} which airlines lacks/);
  assert.deepEqual(unfilled('{{castBrand}} {{x}}', castFor('airlines')), ['x']);
  assert.equal(fill('{{castBrand}}', {}), '{{castBrand}}');
});

test('every vertical fills every story and the talk track with no token left over', () => {
  for (const id of Object.keys(VERTICALS)) {
    const cast = castFor(id);
    assert.doesNotMatch(JSON.stringify(buildStories(cast)), /\{\{/, id); assert.doesNotMatch(JSON.stringify(buildTalkTrack(cast)), /\{\{/, id);
    assert.ok(JSON.stringify(buildStories(cast)).includes(cast.castBrand), id);
  }
});

test('the talk track says the three honesty things: sourced from one deck and UNVERIFIED, the lab invented the rest, Real needs the owner\'s Endpoint Controller', () => {
  const text = JSON.stringify(loadTalkTrack());
  assert.match(text, /UNVERIFIED/); assert.match(text, /release deck/); assert.match(text, /Endpoint Controller/); assert.match(text, /invented/);
});

test('the talk track never copies deck wording: no slide-style number claims (counts such as 184 signatures)', () => {
  const text = JSON.stringify(loadTalkTrack()) + JSON.stringify(STORIES);
  assert.doesNotMatch(text, /\b184\b|\b78\b|\b107\b/);
});

test('GET /api/stories returns the filled stories and talk track for a vertical', async () => {
  const lab = await startLab();
  try {
    const s = (await lab.get('/api/stories')).json;
    assert.equal(s.vertical, 'airlines'); assert.equal(s.stories.length, 10); assert.ok(s.talkTrack.length >= 12); assert.doesNotMatch(JSON.stringify(s), /\{\{/);
    const r = (await lab.get('/api/stories?vertical=retail')).json;
    assert.equal(r.cast.castBrand, 'Northwind Retail');
  } finally { await lab.close(); }
});
