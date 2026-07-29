/*
 * Build script: reads the raw Pokemon Showdown data files and emits a single
 * slimmed bundle at js/data/gamedata.js that assigns window.GAME_DATA.
 * Run with:  node data-build/build.js
 */
const fs = require('fs');
const path = require('path');

const RAW = path.join(__dirname, 'raw');
const OUT = path.join(__dirname, '..', 'src', 'data', 'gamedata.json');

function loadJson(name) {
  return JSON.parse(fs.readFileSync(path.join(RAW, name), 'utf8'));
}
function loadJs(name, exportName) {
  const src = fs.readFileSync(path.join(RAW, name), 'utf8');
  const g = {};
  // The files look like: exports.BattleX = { ... };
  const fn = new Function('exports', src);
  fn(g);
  return g[exportName];
}

const TYPES = ['Bug','Dark','Dragon','Electric','Fairy','Fighting','Fire','Flying',
  'Ghost','Grass','Ground','Ice','Normal','Poison','Psychic','Rock','Steel','Water'];

// ---- Type chart -> multiplier matrix chart[atk][def] ----
const rawTC = loadJs('typechart.js', 'BattleTypeChart');
const CODE_TO_MULT = { 0: 1, 1: 2, 2: 0.5, 3: 0 };
const typechart = {}; // typechart[attacking][defending] = multiplier
for (const atk of TYPES) typechart[atk] = {};
for (const defType of TYPES) {
  const entry = rawTC[defType.toLowerCase()];
  const taken = entry ? entry.damageTaken : {};
  for (const atk of TYPES) {
    const code = taken[atk];
    typechart[atk][defType] = code === undefined ? 1 : (CODE_TO_MULT[code] ?? 1);
  }
}

// ---- Pokedex ----
const rawDex = loadJson('pokedex.json');
const pokedex = {};
for (const [id, p] of Object.entries(rawDex)) {
  if (!p.baseStats || !p.types) continue;        // skip malformed / egg entries
  if (p.num <= 0) continue;                       // skip missingno / CAP (num<0)
  pokedex[id] = {
    name: p.name,
    types: p.types,
    baseStats: p.baseStats,
    abilities: Object.values(p.abilities || {}),
    weightkg: p.weightkg || 0,
    tier: p.tier || null,
    baseSpecies: p.baseSpecies || null,
    forme: p.forme || null,
    isNonstandard: p.isNonstandard || null,
  };
}

// ---- Moves ----
const rawMoves = loadJson('moves.json');
const moves = {};
const KEEP = ['num','name','type','category','basePower','accuracy','priority','pp',
  'target','flags','secondary','secondaries','boosts','self','drain','recoil',
  'multihit','ohko','critRatio','willCrit','status','volatileStatus','forceSwitch',
  'selfSwitch','breaksProtect','ignoreDefensive','ignoreImmunity','overrideOffensiveStat',
  'overrideDefensiveStat','damage','heal','shortDesc','basePowerCallback','sideCondition',
  'weather','terrain','isZ','isMax','noSketch','isNonstandard'];
for (const [id, m] of Object.entries(rawMoves)) {
  if (!m.name) continue;
  const slim = {};
  for (const k of KEEP) if (m[k] !== undefined) slim[k] = m[k];
  // basePowerCallback can't be serialized as a function; flag it so the engine
  // knows the listed basePower is variable / situational.
  if (typeof m.basePowerCallback === 'function') { slim.variablePower = true; delete slim.basePowerCallback; }
  moves[id] = slim;
}

// ---- Abilities ----
const rawAb = loadJs('abilities.js', 'BattleAbilities');
const abilities = {};
for (const [id, a] of Object.entries(rawAb)) {
  if (!a.name) continue;
  abilities[id] = { name: a.name, shortDesc: a.shortDesc || a.desc || '', rating: a.rating ?? 0 };
}

// ---- Items ----
const rawIt = loadJs('items.js', 'BattleItems');
const items = {};
for (const [id, it] of Object.entries(rawIt)) {
  if (!it.name) continue;
  items[id] = {
    name: it.name,
    shortDesc: it.shortDesc || it.desc || '',
    isBerry: !!it.isBerry,
    naturalGift: it.naturalGift || null,
    megaStone: it.megaStone || null,
  };
}

const bundle = { types: TYPES, typechart, pokedex, moves, abilities, items,
  meta: { built: new Date().toISOString(), source: 'Pokemon Showdown (play.pokemonshowdown.com/data)' } };

fs.writeFileSync(OUT, JSON.stringify(bundle));

const kb = (fs.statSync(OUT).size / 1024).toFixed(0);
console.log(`Wrote ${OUT}`);
console.log(`  ${Object.keys(pokedex).length} species, ${Object.keys(moves).length} moves, ` +
  `${Object.keys(abilities).length} abilities, ${Object.keys(items).length} items`);
console.log(`  bundle size: ${kb} KB`);
