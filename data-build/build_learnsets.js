/*
 * Slim learnsets -> src/data/learnsets.json = { speciesId: [moveId, ...] }.
 * Only moves legal in the current gen (source tag starts with "9"), merged up
 * the evolution chain (a mon can use moves from its pre-evolutions).
 *   node data-build/build_learnsets.js
 */
const fs = require('fs');
const path = require('path');
const RAW = path.join(__dirname, 'raw');
const OUT = path.join(__dirname, '..', 'src', 'data', 'learnsets.json');
const toID = (s) => ('' + (s || '')).toLowerCase().replace(/[^a-z0-9]+/g, '');

const dex = JSON.parse(fs.readFileSync(path.join(RAW, 'pokedex.json'), 'utf8'));
const g = {}; new Function('exports', fs.readFileSync(path.join(RAW, 'learnsets.js'), 'utf8'))(g);
const L = g.BattleLearnsets;

// gen9-legal moves directly on one learnset entry
function gen9Moves(id, into) {
  const e = L[id];
  if (!e || !e.learnset) return;
  for (const mv in e.learnset) {
    if (e.learnset[mv].some((src) => src[0] === '9')) into.add(mv);
  }
}

const out = {};
for (const [id, p] of Object.entries(dex)) {
  if (!p.num || p.num <= 0) continue;
  const moves = new Set();
  // walk this species + baseSpecies + the whole prevo chain
  let cur = p;
  const seen = new Set();
  while (cur && !seen.has(cur.name)) {
    seen.add(cur.name);
    gen9Moves(toID(cur.name), moves);
    if (cur.baseSpecies) gen9Moves(toID(cur.baseSpecies), moves);
    cur = cur.prevo ? dex[toID(cur.prevo)] : null;
  }
  if (moves.size) out[id] = [...moves].sort();
}

fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`Wrote ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB), ${Object.keys(out).length} species`);
console.log('  garchomp:', out.garchomp.length, 'moves; rotomwash:', (out.rotomwash || []).length);
