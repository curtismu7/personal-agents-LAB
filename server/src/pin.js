// Pins and paths. REPO_ROOT for the tests; the diagram file is pinned by server/diagrams/diagrams.sha256 (a hash per line, `<sha256>  <file>`).
// Returns the list of problems (empty = pinned).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DIAGRAM_PIN_FILE = path.join(REPO_ROOT, 'server/diagrams/diagrams.sha256');
export const DIAGRAM_FILES = ['personal-agents.json'];

export function checkDiagramPin({ root = REPO_ROOT, pinFile = DIAGRAM_PIN_FILE } = {}) {
  const problems = [];
  const pinned = new Map(fs.readFileSync(pinFile, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => { const [hash, ...rest] = l.split(/\s+/); return [rest.join(' '), hash]; }));
  for (const f of DIAGRAM_FILES) {
    const rel = `server/diagrams/${f}`;
    if (!pinned.has(f)) { problems.push(`${rel}: not in the pin file`); continue; }
    let actual;
    try { actual = createHash('sha256').update(fs.readFileSync(path.join(root, rel))).digest('hex'); } catch { problems.push(`${rel}: missing`); continue; }
    if (actual !== pinned.get(f)) problems.push(`${rel}: edited (hash differs from the pin)`);
  }
  for (const f of pinned.keys()) if (!DIAGRAM_FILES.includes(f)) problems.push(`${f}: pinned but not a lab diagram`);
  return problems;
}
