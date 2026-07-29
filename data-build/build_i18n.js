/*
 * Build Korean-name lookup for species / moves / abilities / items, keyed by
 * Pokémon Showdown id, from PokéAPI CSV data. Emits js/data/i18n_ko.js.
 *   node data-build/build_i18n.js
 * Korean local_language_id in PokéAPI is 3.
 */
const fs = require('fs');
const path = require('path');
const RAW = path.join(__dirname, 'raw');
const OUT = path.join(__dirname, '..', 'src', 'data', 'i18n_ko.json');
const KO = '3';
const toID = (s) => ('' + (s || '')).toLowerCase().replace(/[^a-z0-9]+/g, '');

// Minimal CSV parser (handles quoted fields with commas).
function parseCSV(file) {
  const text = fs.readFileSync(path.join(RAW, file), 'utf8');
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const cells = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else { if (c === '"') q = true; else if (c === ',') { cells.push(cur); cur = ''; } else cur += c; }
    }
    cells.push(cur); rows.push(cells);
  }
  return rows;
}

// Load a *_names.csv -> { entityId: koName }
function koNames(namesFile, idCol) {
  const rows = parseCSV(namesFile);
  const header = rows[0];
  const langCol = header.findIndex((h) => h === 'local_language_id');
  const nameCol = header.findIndex((h) => h === 'name');
  const idIdx = header.findIndex((h) => h === idCol);
  const out = {};
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r[langCol] !== KO) continue;
    out[r[idIdx]] = r[nameCol];
  }
  return out;
}
// Load an entity csv -> { toID(identifier): entityId }  and  { entityId: identifier }
function identifiers(file) {
  const rows = parseCSV(file);
  const header = rows[0];
  const idIdx = header.findIndex((h) => h === 'id');
  const identIdx = header.findIndex((h) => h === 'identifier');
  const byIdToEntity = {}; // toID(identifier) -> id
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[idIdx]) continue;
    byIdToEntity[toID(r[identIdx])] = r[idIdx];
  }
  return byIdToEntity;
}

// ---- Species: PokéAPI species_id == national dex number ----
const speciesKoByNum = koNames('pokemon_species_names.csv', 'pokemon_species_id');
const dex = JSON.parse(fs.readFileSync(path.join(RAW, 'pokedex.json'), 'utf8'));
const REGION_KO = { Alola: '알로라', Galar: '가라르', Hisui: '히스이', Paldea: '팔데아' };
// Korean labels for common formes (competitively relevant ones).
const FORME_KO = {
  Wash: '워시', Heat: '히트', Frost: '프로스트', Fan: '스핀', Mow: '커트',
  Therian: '영물', Incarnate: '화신', Origin: '오리진', Altered: '어나더',
  Sky: '스카이', Land: '랜드', Attack: '어택', Defense: '디펜스', Speed: '스피드',
  Sunny: '태양', Rainy: '빗물', Snowy: '눈', Primal: '원시', Complete: '퍼펙트',
  '10%': '10%', Zen: '달마모드', Blade: '블레이드', Shield: '실드', Crowned: '검왕',
  'Rapid-Strike': '연격', 'Single-Strike': '일격', 'Low-Key': '로우키', Amped: '하이',
  'Dawn-Wings': '박모', 'Dusk-Mane': '황혼', 'Ice': '아이스', 'Dada': '대드',
  Hero: '용맹', Wellspring: '우물', Hearthflame: '화덕', Cornerstone: '주춧돌', Teal: '벽록',
};
const species = {};
for (const [id, p] of Object.entries(dex)) {
  if (!p.num || p.num <= 0) continue;
  const baseKo = speciesKoByNum[p.num];
  if (!baseKo) continue;
  if (!p.forme) { species[id] = baseKo; continue; }
  // Formes: build a reasonable Korean label from the base + forme.
  const f = p.forme;
  if (/^Mega/.test(f)) {
    const suffix = /Mega-X/.test(f) ? ' X' : /Mega-Y/.test(f) ? ' Y' : '';
    species[id] = '메가 ' + baseKo + suffix;
  } else if (REGION_KO[f]) {
    species[id] = baseKo + ' (' + REGION_KO[f] + ')';
  } else if (FORME_KO[f]) {
    species[id] = baseKo + ' (' + FORME_KO[f] + ')';
  } else {
    species[id] = baseKo + ' (' + f + ')';
  }
}

// ---- Moves ----
const moveIdentToId = identifiers('moves.csv');
const moveKoById = koNames('move_names.csv', 'move_id');
const moves = {};
for (const id in dex) { /* no-op to keep lint calm */ break; }
for (const mid in JSON.parse('{}')) {}
const showMoves = JSON.parse(fs.readFileSync(path.join(RAW, 'moves.json'), 'utf8'));
for (const [sid, m] of Object.entries(showMoves)) {
  if (!m.name) continue;
  const key = toID(m.name);
  const entityId = moveIdentToId[key];
  const ko = entityId && moveKoById[entityId];
  if (ko) moves[sid] = ko;
}

// ---- Abilities ----
const abilIdentToId = identifiers('abilities.csv');
const abilKoById = koNames('ability_names.csv', 'ability_id');
const showAb = (function () { const g = {}; new Function('exports', fs.readFileSync(path.join(RAW, 'abilities.js'), 'utf8'))(g); return g.BattleAbilities; })();
const abilities = {};
for (const [aid, a] of Object.entries(showAb)) {
  if (!a.name) continue;
  const entityId = abilIdentToId[toID(a.name)];
  const ko = entityId && abilKoById[entityId];
  if (ko) abilities[aid] = ko;
}

// ---- Items ----
const itemIdentToId = identifiers('items.csv');
const itemKoById = koNames('item_names.csv', 'item_id');
const showItems = (function () { const g = {}; new Function('exports', fs.readFileSync(path.join(RAW, 'items.js'), 'utf8'))(g); return g.BattleItems; })();
const items = {};
for (const [iid, it] of Object.entries(showItems)) {
  if (!it.name) continue;
  const entityId = itemIdentToId[toID(it.name)];
  const ko = entityId && itemKoById[entityId];
  if (ko) items[iid] = ko;
}

const bundle = { species, moves, abilities, items };
fs.writeFileSync(OUT, JSON.stringify(bundle));
console.log(`Wrote ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
console.log(`  species ${Object.keys(species).length}, moves ${Object.keys(moves).length}, abilities ${Object.keys(abilities).length}, items ${Object.keys(items).length}`);
console.log('  samples:', species.garchomp, species.charizardmegax, moves.earthquake, abilities.levitate, items.lifeorb, items.leftovers);
