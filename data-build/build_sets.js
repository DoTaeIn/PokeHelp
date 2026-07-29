/*
 * Build a compact competitive-sets profile per species from Smogon set data
 * (Pokémon Showdown / pkmn.cc). Emits js/data/sets.js -> window.GAME_SETS.
 * For each species we aggregate the likely moves / items / abilities / spreads
 * across the singles formats most representative of Pokémon Champions.
 *   node data-build/build_sets.js
 */
const fs = require('fs');
const path = require('path');
const RAW = path.join(__dirname, 'raw');
const OUT = path.join(__dirname, '..', 'src', 'data', 'sets.json');

const toID = (s) => ('' + (s || '')).toLowerCase().replace(/[^a-z0-9]+/g, '');

// Singles formats we trust, in priority order (Champions is a Mega singles meta,
// so gen7 battlespotsingles/OU-tier lead). Doubles/VGC formats are excluded.
const FORMAT_WEIGHT = {
  battlespotsingles: 3, battlestadiumsingles: 3,
  ou: 2, ubers: 1.5, uu: 1.3, ru: 1, nu: 0.8, pu: 0.6,
  monotype: 0.8, '1v1': 0.6, letsgoou: 0.5, anythinggoes: 0.8,
};

function loadSets(file) { return JSON.parse(fs.readFileSync(path.join(RAW, file), 'utf8')); }

// Add a value to a frequency map with a weight.
function bump(map, key, w) { if (!key) return; map[key] = (map[key] || 0) + w; }

// Flatten a set's move slots: strings and alternative-arrays -> [move, weight].
function collectMoves(freq, moves, w) {
  if (!Array.isArray(moves)) return;
  for (const slot of moves) {
    if (Array.isArray(slot)) { const each = w / slot.length; for (const m of slot) bump(freq, m, each); }
    else bump(freq, slot, w);
  }
}
function collectOne(freq, val, w) {
  if (val == null) return;
  if (Array.isArray(val)) { const each = w / val.length; for (const v of val) bump(freq, v, each); }
  else bump(freq, val, w);
}

function profileFor(name, sources) {
  const moveF = {}, itemF = {}, abilF = {}, natF = {};
  const spreads = [];
  let seen = 0;
  for (const src of sources) {
    const byFormat = src[name];
    if (!byFormat) continue;
    for (const fmt in byFormat) {
      const fw = FORMAT_WEIGHT[fmt];
      if (!fw) continue; // skip doubles/vgc/etc.
      const sets = byFormat[fmt];
      for (const setName in sets) {
        const s = sets[setName];
        seen++;
        collectMoves(moveF, s.moves, fw);
        collectOne(itemF, s.item, fw);
        collectOne(abilF, s.ability, fw);
        collectOne(natF, s.nature, fw);
        if (s.evs) {
          const nat = Array.isArray(s.nature) ? s.nature[0] : s.nature;
          spreads.push({ nature: nat || 'Serious', evs: s.evs, w: fw });
        }
      }
    }
    if (seen) break; // prefer the first source (gen7) that has this species
  }
  if (!seen) return null;
  return {
    moves: topList(moveF, 12),
    items: topList(itemF, 6),
    abilities: topList(abilF, 4),
    natures: topList(natF, 4),
    spreads: dedupeSpreads(spreads).slice(0, 4),
  };
}

// Return [[id, roundedWeight], ...] sorted desc, keyed by Showdown id.
function topList(freq, n) {
  const byId = {};
  for (const k in freq) { const id = toID(k); byId[id] = (byId[id] || 0) + freq[k]; }
  return Object.entries(byId).sort((a, b) => b[1] - a[1]).slice(0, n)
    .map(([id, w]) => [id, Math.round(w * 100) / 100]);
}
function dedupeSpreads(spreads) {
  const seen = new Set(); const out = [];
  spreads.sort((a, b) => b.w - a.w);
  for (const s of spreads) {
    const key = s.nature + ':' + JSON.stringify(s.evs);
    if (seen.has(key)) continue; seen.add(key);
    out.push({ nature: s.nature, evs: s.evs });
  }
  return out;
}

const gen7 = loadSets('sets_gen7.json');
const gen9 = loadSets('sets_gen9.json');
const sources = [gen7, gen9];

// Union of all species names across sources.
const names = new Set();
for (const src of sources) for (const k in src) names.add(k);

const out = {};
let count = 0;
for (const name of names) {
  const prof = profileFor(name, sources);
  if (prof) { out[toID(name)] = prof; count++; }
}

fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`Wrote ${OUT}`);
console.log(`  ${count} species with set profiles; ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
console.log('  sample (garchomp):', JSON.stringify(out.garchomp));
