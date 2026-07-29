/* Damage calculator (Gen 9-ish). Depends on Engine (stats, typechart) + GAME_DATA.
 *
 * A "combatant" passed in is a resolved object:
 *   { species, level, types, stats:{hp,atk,def,spa,spd,spe}, maxHP, curHP,
 *     boosts:{atk,def,spa,spd,spe}, status, abilityId, itemId, teraType }
 * Use Engine.resolve(set) to build one from a raw set.
 */
import { Engine } from './core.js';
const toID = (s) => Engine.toID(s);

  // ---- round-half-down, as the games do ----
  function pokeRound(x) {
    return x - Math.floor(x) > 0.5 ? Math.ceil(x) : Math.floor(x);
  }

  // Resolve a raw set into a combatant with computed stats & battle state.
  // If set.mega is true and the held item is this species' Mega Stone, the
  // combatant becomes its Mega forme (stats, typing, and ability all change,
  // and the stone is treated as consumed — no held-item effects).
  function resolve(set) {
    let dex = Engine.species(set.species);
    if (!dex) return null;
    const baseName = dex.name;
    let speciesId = toID(set.species);
    let abilityId = toID(set.ability);
    let itemId = toID(set.item);
    let isMega = false;
    if (set.mega) {
      const mid = Engine.megaFormeFor(speciesId, itemId);
      const mdex = mid && Engine.species(mid);
      if (mdex) {
        dex = mdex; speciesId = mid; isMega = true;
        abilityId = toID(mdex.abilities[0]); // Mega forces its own ability
        itemId = '';                          // stone consumed
      }
    }
    const stats = Engine.computeStatsFrom(dex, set);
    const maxHP = stats.hp;
    return {
      species: dex.name,
      baseSpecies: baseName,
      speciesId,
      isMega,
      level: set.level || 50,
      types: set.teraType ? [set.teraType] : dex.types.slice(),
      origTypes: dex.types.slice(),
      teraType: set.teraType || null,
      stats,
      maxHP,
      curHP: set.curHP == null ? maxHP : set.curHP,
      boosts: Object.assign({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, set.boosts || {}),
      status: set.status || null,
      abilityId,
      itemId,
      raw: set,
    };
  }

  // Type-boosting held items -> {type, mult}. Covers the common damage items.
  const TYPE_ITEMS = {
    charcoal: ['Fire', 1.2], mysticwater: ['Water', 1.2], magnet: ['Electric', 1.2],
    miracleseed: ['Grass', 1.2], nevermeltice: ['Ice', 1.2], blackbelt: ['Fighting', 1.2],
    poisonbarb: ['Poison', 1.2], softsand: ['Ground', 1.2], sharpbeak: ['Flying', 1.2],
    twistedspoon: ['Psychic', 1.2], silverpowder: ['Bug', 1.2], hardstone: ['Rock', 1.2],
    spelltag: ['Ghost', 1.2], dragonfang: ['Dragon', 1.2], blackglasses: ['Dark', 1.2],
    metalcoat: ['Steel', 1.2], fairyfeather: ['Fairy', 1.2], silkscarf: ['Normal', 1.2],
    // Plates (1.2) — a few common ones
    flameplate: ['Fire', 1.2], splashplate: ['Water', 1.2], zapplate: ['Electric', 1.2],
    meadowplate: ['Grass', 1.2], icicleplate: ['Ice', 1.2], fistplate: ['Fighting', 1.2],
    toxicplate: ['Poison', 1.2], earthplate: ['Ground', 1.2], skyplate: ['Flying', 1.2],
    mindplate: ['Psychic', 1.2], insectplate: ['Bug', 1.2], stoneplate: ['Rock', 1.2],
    spookyplate: ['Ghost', 1.2], dracoplate: ['Dragon', 1.2], dreadplate: ['Dark', 1.2],
    ironplate: ['Steel', 1.2], pixieplate: ['Fairy', 1.2],
  };

  // Abilities that give a flat type-damage multiplier when attacking with that type.
  const TYPE_ABILITIES = {
    transistor: ['Electric', 1.5], dragonsmaw: ['Dragon', 1.5], rockypayload: ['Rock', 1.5],
    steelworker: ['Steel', 1.5], steelyspirit: ['Steel', 1.5], waterbubble: ['Water', 2],
  };

  const WEATHER = { rain: 'rain', sun: 'sun', sunny: 'sun', sand: 'sand', sandstorm: 'sand', snow: 'snow', hail: 'hail' };

  /* Main calc.
   * atk, def: resolved combatants. move: raw move object or id/name. field: {weather,terrain,reflect,lightscreen,auroraveil}.
   * opts: {crit:bool}
   * Returns a result object (see bottom) or a null-ish result for status/no-damage moves.
   */
  function calc(atk, def, move, field, opts) {
    field = field || {};
    opts = opts || {};
    if (typeof move === 'string') move = Engine.move(move);
    if (!move) return { error: 'unknown move' };

    const category = move.category;
    if (category === 'Status') {
      return { move: move.name, category, damage: [0, 0], pct: [0, 0], effectiveness: null, isStatus: true };
    }

    // --- Type effectiveness (with defensive ability immunities) ---
    let moveType = move.type;
    const eff = defEffectiveness(moveType, def, move);
    if (eff.mult === 0) {
      return { move: move.name, category, damage: [0, 0], pct: [0, 0], effectiveness: 0,
        immuneReason: eff.reason, isStatus: false };
    }
    const typeEff = eff.mult;

    // --- Base power (+ ability BP mods) ---
    let bp = typeof move.basePower === 'number' ? move.basePower : 0;
    if (move.variablePower && !bp) bp = 60; // rough placeholder for variable-power moves
    bp = Math.max(1, bp);
    const contact = !!(move.flags && move.flags.contact);
    const sound = !!(move.flags && move.flags.sound);
    const punch = !!(move.flags && move.flags.punch);
    const bite = !!(move.flags && move.flags.bite);
    const pulse = !!(move.flags && move.flags.pulse);
    if (atk.abilityId === 'technician' && bp <= 60) bp = Math.floor(bp * 1.5);
    if (atk.abilityId === 'ironfist' && punch) bp = Math.floor(bp * 1.2);
    if (atk.abilityId === 'strongjaw' && bite) bp = Math.floor(bp * 1.5);
    if (atk.abilityId === 'megalauncher' && pulse) bp = Math.floor(bp * 1.5);
    if (atk.abilityId === 'punkrock' && sound) bp = Math.floor(bp * 1.3);

    // --- Offensive & defensive stats ---
    const crit = !!opts.crit;
    const A = offensiveStat(atk, move, crit);
    const D = defensiveStat(def, move, crit, field);

    // --- Base damage ---
    let base = Math.floor(Math.floor((Math.floor((2 * atk.level) / 5 + 2) * bp * A.value) / D.value) / 50) + 2;

    // Weather on base
    let weatherMod = 1;
    const w = WEATHER[toID(field.weather || '')];
    if (w === 'rain') { if (moveType === 'Water') weatherMod = 1.5; else if (moveType === 'Fire') weatherMod = 0.5; }
    else if (w === 'sun') { if (moveType === 'Fire') weatherMod = 1.5; else if (moveType === 'Water') weatherMod = 0.5; }
    if (weatherMod !== 1) base = pokeRound(base * weatherMod);

    if (crit) base = Math.floor(base * 1.5);

    // --- STAB (after Tera you keep STAB on original types AND the tera type;
    //     if the tera type matches an original type, STAB becomes 2x) ---
    let stab = 1;
    const matchTera = atk.teraType && moveType === atk.teraType;
    const matchOrig = atk.origTypes.includes(moveType);
    if (matchTera || matchOrig) {
      stab = matchTera && matchOrig ? 2 : 1.5;
      if (atk.abilityId === 'adaptability') stab = stab === 2 ? 2.25 : 2;
    }

    // --- Final "other" multiplier chain ---
    let other = 1;
    // Screens (single-battle 0.5)
    if (!crit) {
      if (category === 'Physical' && (field.reflect || field.auroraveil)) other *= 0.5;
      if (category === 'Special' && (field.lightscreen || field.auroraveil)) other *= 0.5;
    }
    // Attacker item
    const itemT = TYPE_ITEMS[atk.itemId];
    if (itemT && itemT[0] === moveType) other *= itemT[1];
    if (atk.itemId === 'lifeorb') other *= 1.3;
    if (atk.itemId === 'expertbelt' && typeEff > 1) other *= 1.2;
    if (atk.itemId === 'muscleband' && category === 'Physical') other *= 1.1;
    if (atk.itemId === 'wiseglasses' && category === 'Special') other *= 1.1;
    // Attacker ability
    const abT = TYPE_ABILITIES[atk.abilityId];
    if (abT && abT[0] === moveType) other *= abT[1];
    if (atk.abilityId === 'toughclaws' && contact) other *= 1.3;
    if (atk.abilityId === 'sheerforce' && (move.secondary || (move.secondaries && move.secondaries.length))) other *= 1.3;
    if (atk.abilityId === 'neuroforce' && typeEff > 1) other *= 1.25;
    if (atk.abilityId === 'tintedlens' && typeEff < 1) other *= 2;
    if (atk.abilityId === 'sandforce' && w === 'sand' && ['Rock', 'Ground', 'Steel'].includes(moveType)) other *= 1.3;
    if ((atk.abilityId === 'sharpness') && move.flags && move.flags.slicing) other *= 1.5;
    // pinch abilities (Overgrow etc.) when attacker <= 1/3 HP
    if (atk.curHP <= atk.maxHP / 3) {
      const pinch = { overgrow: 'Grass', blaze: 'Fire', torrent: 'Water', swarm: 'Bug' }[atk.abilityId];
      if (pinch && pinch === moveType) other *= 1.5;
    }
    // Defender ability/item damage reducers
    if ((def.abilityId === 'multiscale' || def.abilityId === 'shadowshield') && def.curHP >= def.maxHP) other *= 0.5;
    if ((def.abilityId === 'filter' || def.abilityId === 'solidrock' || def.abilityId === 'prismarmor') && typeEff > 1) other *= 0.75;
    if (def.abilityId === 'fluffy' && contact) other *= 0.5;
    if (def.abilityId === 'punkrock' && sound) other *= 0.5;
    if (def.abilityId === 'icescales' && category === 'Special') other *= 0.5;
    if (def.abilityId === 'thickfat' && (moveType === 'Fire' || moveType === 'Ice')) other *= 0.5;
    if (def.abilityId === 'heatproof' && moveType === 'Fire') other *= 0.5;
    if (def.abilityId === 'purifyingsalt' && moveType === 'Ghost') other *= 0.5;
    if (def.abilityId === 'dryskin' && moveType === 'Fire') other *= 1.25;
    if (def.abilityId === 'fluffy' && moveType === 'Fire') other *= 2;
    if (def.itemId === 'assaultvest' && category === 'Special') { /* handled in defensiveStat */ }

    // --- Burn (physical, not Guts) ---
    const burned = atk.status === 'brn' && category === 'Physical' &&
      atk.abilityId !== 'guts' && toID(move.name) !== 'facade';

    // --- Roll out 16 damage values ---
    const damages = [];
    for (let r = 85; r <= 100; r++) {
      let d = Math.floor((base * r) / 100);
      d = pokeRound(d * stab);
      d = Math.floor(d * typeEff);
      if (burned) d = Math.floor(d * 0.5);
      d = pokeRound(d * other);
      damages.push(Math.max(1, d));
    }
    const min = damages[0], max = damages[damages.length - 1];
    const hp = def.curHP;
    const pct = [+((min / def.maxHP) * 100).toFixed(1), +((max / def.maxHP) * 100).toFixed(1)];

    return {
      move: move.name, category, type: moveType,
      damage: [min, max], damages, pct,
      effectiveness: typeEff,
      stab, crit,
      ko: koChance(damages, hp),
      A: A.value, D: D.value, bp,
      notes: [...A.notes, ...D.notes],
    };
  }

  // Effectiveness incl. defensive-ability immunities. Returns {mult, reason}.
  function defEffectiveness(moveType, def, move) {
    // Ability-based immunities
    const ab = def.abilityId;
    const immunities = {
      levitate: 'Ground', voltabsorb: 'Electric', lightningrod: 'Electric', motordrive: 'Electric',
      waterabsorb: 'Water', stormdrain: 'Water', dryskin: 'Water', sapsipper: 'Grass',
      flashfire: 'Fire', wellbakedbody: 'Fire', eareater: 'Ground',
    };
    if (immunities[ab] === moveType && !(move.flags && move.flags.ignoreImmunity)) {
      return { mult: 0, reason: prettyAbility(ab) };
    }
    let mult = Engine.effectiveness(moveType, def.types);
    return { mult, reason: null };
  }

  function offensiveStat(atk, move, crit) {
    const notes = [];
    let key = move.category === 'Physical' ? 'atk' : 'spa';
    if (move.overrideOffensiveStat) key = move.overrideOffensiveStat; // e.g. Body Press -> def
    let stage = atk.boosts[key] || 0;
    if (crit && stage < 0) stage = 0; // crits ignore attacker's negative boosts
    let value = atk.stats[key] * Engine.stageMult(stage);
    // Ability multipliers on the raw stat
    if (key === 'atk') {
      if (atk.abilityId === 'hugepower' || atk.abilityId === 'purepower') { value *= 2; notes.push('Huge/Pure Power ×2'); }
      if (atk.abilityId === 'hustle') value *= 1.5;
      if (atk.abilityId === 'guts' && atk.status) { value *= 1.5; notes.push('Guts ×1.5'); }
      if (atk.itemId === 'choiceband') { value *= 1.5; notes.push('Choice Band'); }
    } else if (key === 'spa') {
      if (atk.abilityId === 'solarpower') value *= 1.5;
      if (atk.itemId === 'choicespecs') { value *= 1.5; notes.push('Choice Specs'); }
    }
    return { value: Math.floor(value), notes };
  }

  function defensiveStat(def, move, crit, field) {
    const notes = [];
    let key = move.category === 'Physical' ? 'def' : 'spd';
    if (move.overrideDefensiveStat) key = move.overrideDefensiveStat; // Psyshock etc. -> def
    let stage = def.boosts[key] || 0;
    if (crit && stage > 0) stage = 0; // crits ignore defender's positive boosts
    let value = def.stats[key] * Engine.stageMult(stage);
    const w = WEATHER[toID((field && field.weather) || '')];
    if (key === 'spd' && w === 'sand' && def.types.includes('Rock')) { value *= 1.5; notes.push('Sand SpD ×1.5'); }
    if (key === 'spd' && def.itemId === 'assaultvest') { value *= 1.5; notes.push('Assault Vest'); }
    if (def.itemId === 'eviolite') { value *= 1.5; notes.push('Eviolite'); }
    if (key === 'def' && def.abilityId === 'furcoat') value *= 2;
    if (key === 'def' && def.abilityId === 'marvelscale' && def.status) value *= 1.5;
    return { value: Math.floor(value), notes };
  }

  // KO analysis from the 16 rolls vs remaining HP.
  function koChance(damages, hp) {
    const min = damages[0], max = damages[damages.length - 1];
    const ohko = damages.filter((d) => d >= hp).length / damages.length;
    const guaranteedHits = Math.ceil(hp / min);   // worst-case hits to KO
    const bestHits = Math.ceil(hp / max);          // best-case hits to KO
    let label;
    if (ohko >= 1) label = 'Guaranteed OHKO';
    else if (ohko > 0) label = Math.round(ohko * 100) + '% OHKO';
    else if (guaranteedHits === bestHits) label = 'Guaranteed ' + guaranteedHits + 'HKO';
    else label = bestHits + '–' + guaranteedHits + 'HKO';
    return { ohko, guaranteedHits, bestHits, label };
  }

  function prettyAbility(id) {
    const a = Engine.ability(id);
    return a ? a.name : id;
  }

  Engine.resolve = resolve;
  Engine.calc = calc;
  Engine.pokeRound = pokeRound;
