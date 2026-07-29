/* Stats & identifiers. Attaches its API to the shared Engine object. */
import { Engine } from './core.js';
import { GAME_DATA } from '../data/index.js';
const D = () => GAME_DATA;

  // Convert a display name to a Showdown id: lowercase alphanumerics only.
  function toID(s) {
    return ('' + (s || '')).toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  // Nature -> [boostedStat, hinderedStat] (null,null for neutral natures).
  const NATURES = {
    Hardy: [null, null], Lonely: ['atk', 'def'], Brave: ['atk', 'spe'], Adamant: ['atk', 'spa'], Naughty: ['atk', 'spd'],
    Bold: ['def', 'atk'], Docile: [null, null], Relaxed: ['def', 'spe'], Impish: ['def', 'spa'], Lax: ['def', 'spd'],
    Timid: ['spe', 'atk'], Hasty: ['spe', 'def'], Serious: [null, null], Jolly: ['spe', 'spa'], Naive: ['spe', 'spd'],
    Modest: ['spa', 'atk'], Mild: ['spa', 'def'], Quiet: ['spa', 'spe'], Bashful: [null, null], Rash: ['spa', 'spd'],
    Calm: ['spd', 'atk'], Gentle: ['spd', 'def'], Sassy: ['spd', 'spe'], Careful: ['spd', 'spa'], Quirky: [null, null],
  };
  const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

  function natureMod(nature, stat) {
    const n = NATURES[nature] || [null, null];
    if (n[0] === stat) return 1.1;
    if (n[1] === stat) return 0.9;
    return 1.0;
  }

  // Compute one actual stat. HP uses a different formula.
  function calcStat(stat, base, iv, ev, level, nature) {
    iv = iv == null ? 31 : iv;
    ev = ev == null ? 0 : ev;
    if (stat === 'hp') {
      if (base === 1) return 1; // Shedinja
      return Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + level + 10;
    }
    const val = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + 5;
    return Math.floor(val * natureMod(nature, stat));
  }

  // Given a set {species, level, nature, evs, ivs}, return all 6 actual stats.
  function computeStats(set) {
    const dex = D().pokedex[toID(set.species)];
    if (!dex) return null;
    return computeStatsFrom(dex, set);
  }
  // Same, but against an explicit dex entry (used for Mega formes).
  function computeStatsFrom(dex, set) {
    if (!dex) return null;
    const level = set.level || 50;
    const evs = set.evs || {};
    const ivs = set.ivs || {};
    const out = {};
    for (const k of STAT_KEYS) {
      out[k] = calcStat(k, dex.baseStats[k], ivs[k], evs[k], level, set.nature || 'Serious');
    }
    return out;
  }

  // ---- Mega Evolution helpers (Pokémon Champions' launch gimmick) ----
  // Natures legal in Champions: every stat-changing nature, plus Serious only
  // among the neutral ones (Hardy/Docile/Bashful/Quirky were removed).
  const CHAMPIONS_NATURES = Object.keys(NATURES).filter(
    (n) => n === 'Serious' || NATURES[n][0] !== null
  );

  // Non-berry, non-stone items legal in Pokémon Champions. Berries and Mega
  // Stones are added programmatically in championsItemSet().
  const CHAMPIONS_ITEM_IDS = ['whiteherb', 'choicescarf', 'focussash', 'focusband', 'leftovers',
    'brightpowder', 'quickclaw', 'kingsrock', 'lifeorb', 'muscleband', 'wiseglasses', 'expertbelt',
    'metronome', 'bigroot', 'lightclay', 'heatrock', 'icyrock', 'smoothrock', 'damprock', 'widelens',
    'zoomlens', 'ironball', 'shedshell', 'silkscarf', 'miracleseed', 'charcoal', 'mysticwater', 'magnet',
    'silverpowder', 'sharpbeak', 'hardstone', 'poisonbarb', 'softsand', 'nevermeltice', 'blackbelt',
    'twistedspoon', 'spelltag', 'dragonfang', 'blackglasses', 'metalcoat', 'fairyfeather', 'mentalherb',
    'shellbell', 'scopelens', 'lightball'];
  let _champItems = null;
  function championsItemSet() {
    if (_champItems) return _champItems;
    _champItems = new Set(CHAMPIONS_ITEM_IDS);
    for (const id in D().items) {
      if (D().items[id].isBerry || D().items[id].megaStone) _champItems.add(id);
    }
    return _champItems;
  }
  function isChampionsItem(id) { return championsItemSet().has(toID(id)); }
  function championsItemNames() {
    return [...championsItemSet()].map((id) => D().items[id] && D().items[id].name).filter(Boolean).sort();
  }

  let _megaMap = null;
  function buildMegaMap() {
    _megaMap = {};
    const items = D().items;
    for (const iid in items) {
      const ms = items[iid].megaStone;
      if (!ms) continue;
      for (const base in ms) {
        const bid = toID(base);
        const fid = toID(ms[base]);
        const fdex = D().pokedex[fid];
        if (!fdex) continue; // forme must exist in dex
        // Only real Mega formes: forme label Mega/Mega-X/Mega-Y AND a genuine
        // past-gen forme (isNonstandard "Past"). Fan stones are tagged "Future".
        if (!/^Mega(-[XY])?$/.test(fdex.forme || '')) continue;
        if (fdex.isNonstandard && fdex.isNonstandard !== 'Past') continue;
        (_megaMap[bid] = _megaMap[bid] || []).push({ stoneId: iid, formeId: fid });
      }
    }
  }
  // Mega stones available to a base species: [{stoneId, formeId}].
  function megaStonesFor(speciesId) {
    if (!_megaMap) buildMegaMap();
    return _megaMap[toID(speciesId)] || [];
  }
  function canMega(speciesId) { return megaStonesFor(speciesId).length > 0; }
  // Resolve the Mega forme a (species, held item) pair would become, or null.
  function megaFormeFor(speciesId, itemId) {
    const it = D().items[toID(itemId)];
    if (!it || !it.megaStone) return null;
    for (const base in it.megaStone) {
      if (toID(base) === toID(speciesId)) {
        const fid = toID(it.megaStone[base]);
        if (D().pokedex[fid]) return fid;
      }
    }
    return null;
  }

  // Stat-stage multiplier (for atk/def/spa/spd/spe). stage in [-6,6].
  function stageMult(stage) {
    stage = Math.max(-6, Math.min(6, stage | 0));
    return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
  }

  Engine.toID = toID;
  Engine.NATURES = NATURES;
  Engine.STAT_KEYS = STAT_KEYS;
  Engine.natureMod = natureMod;
  Engine.calcStat = calcStat;
  Engine.computeStats = computeStats;
  Engine.computeStatsFrom = computeStatsFrom;
  Engine.CHAMPIONS_NATURES = CHAMPIONS_NATURES;
  Engine.megaStonesFor = megaStonesFor;
  Engine.canMega = canMega;
  Engine.megaFormeFor = megaFormeFor;
  Engine.isChampionsItem = isChampionsItem;
  Engine.championsItemNames = championsItemNames;
  Engine.CHAMPIONS_ITEM_IDS = CHAMPIONS_ITEM_IDS;
  Engine.stageMult = stageMult;
  Engine.species = (name) => D().pokedex[toID(name)] || null;
  Engine.move = (name) => D().moves[toID(name)] || null;
  Engine.ability = (name) => D().abilities[toID(name)] || null;
  Engine.item = (name) => D().items[toID(name)] || null;
