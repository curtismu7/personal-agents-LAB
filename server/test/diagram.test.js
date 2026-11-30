import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DIAGRAM_NAMES, buildDiagram, hasDiagram, rawDiagram, diagramProblems } from '../src/diagramData.js';
import { checkDiagramPin } from '../src/pin.js';
import { castFor } from '../src/cast.js';
import { startLab } from './helpers.js';

const dir = new URL('../diagrams/', import.meta.url);

test('the diagram is diagram-studio/1 data, loaded by name, valid under the studio\'s checks, and its file matches the pin', () => {
  assert.deepEqual(DIAGRAM_NAMES, ['personal-agents']);
  const doc = rawDiagram('personal-agents');
  assert.deepEqual(diagramProblems(doc), []);
  assert.equal(doc.schema, 'diagram-studio/1'); assert.equal(doc.id, 'personal-agents');
  assert.deepEqual(checkDiagramPin(), []);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['diagrams.sha256', 'personal-agents.json'], 'no other diagram file hides here');
  assert.match(fs.readFileSync(new URL('diagrams.sha256', dir), 'utf8'), /NOT in diagram-studio main yet/, 'the pin says honestly that the studio does not carry it yet');
});

test('an edited diagram file fails the pin', () => {
  const tmp = fs.mkdtempSync(`${process.env.TMPDIR || '/tmp'}/pal-pin-`);
  fs.mkdirSync(`${tmp}/server/diagrams`, { recursive: true });
  fs.writeFileSync(`${tmp}/server/diagrams/personal-agents.json`, `${fs.readFileSync(new URL('personal-agents.json', dir), 'utf8')} `);
  const problems = checkDiagramPin({ root: tmp });
  assert.match(problems.join(), /edited/);
});

test('the shape the page reads has one step per arrow, in the data\'s order, with the boxes\' own positions', () => {
  const d = buildDiagram(castFor('retail'), 'personal-agents');
  const raw = rawDiagram('personal-agents');
  assert.equal(d.steps.length, raw.steps.flatMap((s) => s.edges).length);
  assert.deepEqual(d.nodes.map((n) => [n.id, n.x, n.y]), raw.nodes.map((n) => [n.id, n.x, n.y]));
  for (const s of d.steps) assert.ok(d.nodes.some((n) => n.id === s.from) && d.nodes.some((n) => n.id === s.to));
  assert.ok(d.steps.every((s) => s.label && s.title && s.say));
  assert.ok(d.steps.every((s) => !/^\d/.test(s.label)), 'the page numbers the arrows, so a label carries no number of its own');
  assert.equal(d.steps[0].label, 'one-time link and agent package');
});

test('the diagram keeps the honesty: the deck claims are marked and the lab model is labelled', () => {
  const text = JSON.stringify(rawDiagram('personal-agents'));
  assert.match(text, /UNVERIFIED/); assert.match(text, /lab's own/);
});

test('every surface and sensor the deck names is drawn, and the nodes cover the zero-touch and enforce hops', () => {
  const text = JSON.stringify(rawDiagram('personal-agents')).toLowerCase();
  for (const w of ['jamf', 'intune', 'process creation', 'network extension', 'browser', 'namespace', 'node sensor', 'audit', 'registers at startup']) assert.ok(text.includes(w), w);
});

test('GET /api/diagram by name; default name; an unknown name is a 404 and never reads a path; a bad vertical is a 400', async () => {
  const lab = await startLab();
  try {
    const a = (await lab.get('/api/diagram?name=personal-agents')).json;
    assert.equal(a.name, 'personal-agents'); assert.ok(a.steps.length >= 8);
    assert.equal((await lab.get('/api/diagram')).json.name, 'personal-agents');
    for (const bad of ['nope', '../package', '..%2Fpackage', 'personal-agents.json', '__proto__', 'constructor']) {
      const r = await lab.get(`/api/diagram?name=${bad}`);
      assert.deepEqual([r.status, r.json.error], [404, 'unknown_diagram'], bad);
    }
    assert.equal((await lab.get('/api/diagram?name[]=x')).status, 404);
    assert.equal((await lab.get('/api/diagram?vertical=nope')).status, 400);
    assert.equal(hasDiagram('toString'), false);
  } finally { await lab.close(); }
});
