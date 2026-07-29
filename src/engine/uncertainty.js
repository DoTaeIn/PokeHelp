/* Opponent uncertainty model. Depends on Engine (stats, damage). */
import { Engine } from './core.js';
import { GAME_SETS } from '../data/index.js';
const toID = (s) => Engine.toID(s);
const SETS = () => GAME_SETS || {};

  // Competitive-set profile for a species (moves/items/abilities/spreads), or null.
  function setsProfile(speciesId) { return SETS()[toID(speciesId)] || null; }

  // Candidate spread archetypes. Each produces EVs/nature for a resolved set.
  // Physical/special variants are chosen based on the mon's higher attacking stat.
  const ARCHETYPES = [
    { id: 'offense',  label: 'Fast offensive', weight: 1.0,
      build: (dex) => phys(dex) ? { nature: 'Jolly', evs: { atk: 252, spe: 252, hp: 4 } }
                                : { nature: 'Timid', evs: { spa: 252, spe: 252, hp: 4 } } },
    { id: 'physdef',  label: 'Physically bulky', weight: 0.8,
      build: () => ({ nature: 'Impish', evs: { hp: 252, def: 252, spd: 4 } }) },
    { id: 'specdef',  label: 'Specially bulky', weight: 0.8,
      build: () => ({ nature: 'Careful', evs: { hp: 252, spd: 252, def: 4 } }) },
    { id: 'balanced', label: 'Balanced bulk', weight: 0.9,
      build: () => ({ nature: 'Serious', evs: { hp: 252, def: 128, spd: 128 } }) },
  ];
  function phys(dex) { return dex.baseStats.atk >= dex.baseStats.spa; }

  // Items commonly seen — restricted to Pokémon Champions' legal pool.
  // (Choice Band/Specs, Assault Vest, Rocky Helmet, and Eviolite were cut.)
  const COMMON_ITEMS = [
    { id: 'leftovers', label: 'Leftovers' },
    { id: 'lifeorb', label: 'Life Orb', offense: true },
    { id: 'choicescarf', label: 'Choice Scarf', speed: 1.5, choice: true },
    { id: 'focussash', label: 'Focus Sash', survive: true },
    { id: 'sitrusberry', label: 'Sitrus Berry' },
    { id: 'mentalherb', label: 'Mental Herb' },
  ];

  function createOpponent(species, opts) {
    opts = opts || {};
    const dex = Engine.species(species);
    if (!dex) throw new Error('Unknown species: ' + species);
    return {
      species: dex.name,
      speciesId: toID(species),
      dex,
      level: opts.level || 50,
      revealed: { ability: null, item: null, nature: null, teraType: null },
      revealedEVs: null,      // if the user knows the spread
      knownMoves: [],         // move ids observed
      ruledOutAbilities: [],  // ability ids proven impossible
      speedBounds: { min: null, max: null }, // inferred actual-speed window
      fainted: false,
      curHPpct: 100,
      boosts: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      status: null,
      megaEvolved: false,
      megaFormeId: null,   // set when they Mega Evolve (which forme, for X/Y mons)
    };
  }

  // The dex / species id the opponent is currently battling as (Mega if evolved).
  function effectiveSpeciesId(opp) {
    return opp.megaEvolved && opp.megaFormeId ? opp.megaFormeId : opp.speciesId;
  }
  function effectiveDex(opp) { return Engine.species(effectiveSpeciesId(opp)) || opp.dex; }

  // Record that the opponent Mega Evolved. formeId optional (needed only for
  // dual-mega species like Charizard/Mewtwo); otherwise the sole mega is used.
  function megaEvolve(opp, formeId) {
    const stones = Engine.megaStonesFor(opp.speciesId);
    if (!stones.length) return false;
    opp.megaFormeId = formeId ? toID(formeId) : stones[0].formeId;
    opp.megaEvolved = true;
    // Mega forces its ability; the stone is its held item.
    const mdex = Engine.species(opp.megaFormeId);
    if (mdex) opp.revealed.ability = toID(mdex.abilities[0]);
    return true;
  }

  // ---- Observations narrow the model ----
  function revealAbility(opp, ability) { opp.revealed.ability = toID(ability); }
  function revealItem(opp, item) { opp.revealed.item = item ? toID(item) : 'none'; }
  function revealTera(opp, type) { opp.revealed.teraType = type; }
  function addMove(opp, move) {
    const id = toID(move);
    if (id && !opp.knownMoves.includes(id)) opp.knownMoves.push(id);
  }
  // Record that opponent's actual Speed is at least / at most a value (from turn order).
  function boundSpeed(opp, { atLeast, atMost }) {
    if (atLeast != null) opp.speedBounds.min = Math.max(opp.speedBounds.min ?? -Infinity, atLeast);
    if (atMost != null) opp.speedBounds.max = Math.min(opp.speedBounds.max ?? Infinity, atMost);
  }

  // Legal abilities still possible.
  function possibleAbilities(opp) {
    if (opp.megaEvolved) return [toID(effectiveDex(opp).abilities[0])];
    if (opp.revealed.ability) return [opp.revealed.ability];
    const legal = opp.dex.abilities.map(toID);
    return legal.filter((a) => !opp.ruledOutAbilities.includes(a));
  }

  // Items still possible (list of {id,label,...}).
  function possibleItems(opp) {
    if (opp.megaEvolved) return [{ id: '', label: 'Mega Stone (consumed)' }];
    if (opp.revealed.item) {
      if (opp.revealed.item === 'none') return [{ id: '', label: 'No item' }];
      const it = Engine.item(opp.revealed.item);
      return [{ id: opp.revealed.item, label: it ? it.name : opp.revealed.item }];
    }
    // A revealed Choice-lock or held-item behavior could be inferred; default to common set.
    return COMMON_ITEMS.slice();
  }

  // Predicted moves for the opponent from its competitive-set profile: the most
  // common moves it hasn't already revealed. Returns [{id, name, weight}].
  function likelyMoves(opp, n) {
    const prof = setsProfile(opp.speciesId);
    if (!prof) return [];
    const known = new Set(opp.knownMoves);
    return prof.moves
      .filter(([id]) => !known.has(id) && isLegalMove(id))
      .slice(0, n || 6)
      .map(([id, w]) => ({ id, name: Engine.move(id).name, weight: w }));
  }
  // A move that still exists in the current game (gen 9 / Champions):
  // Showdown flags removed moves (Hidden Power, Return, Pursuit, …) as nonstandard.
  function isLegalMove(id) {
    const mv = Engine.move(id);
    return !!mv && !mv.isNonstandard;
  }

  // Profile-derived spreads (weighted), or archetype fallback if no profile.
  function predictedSpreads(opp, eDex, role) {
    const prof = setsProfile(opp.speciesId);
    if (opp.revealed.nature && opp.revealedEVs) return [{ nature: opp.revealed.nature, evs: opp.revealedEVs, weight: 1 }];
    if (prof && prof.spreads && prof.spreads.length) {
      return prof.spreads.map((s, i) => ({ nature: s.nature, evs: s.evs, weight: 1 - i * 0.15 }));
    }
    return pickArchetypes(opp, role).map((a) => { const b = a.build(eDex); return { nature: b.nature, evs: b.evs, weight: a.weight }; });
  }
  // Profile-derived abilities (still legal), or all legal.
  function predictedAbilities(opp) {
    if (opp.megaEvolved || opp.revealed.ability) return possibleAbilities(opp);
    const prof = setsProfile(opp.speciesId);
    const legal = possibleAbilities(opp);
    if (prof && prof.abilities && prof.abilities.length) {
      const fromProf = prof.abilities.map(([id]) => id).filter((id) => legal.includes(id));
      if (fromProf.length) return fromProf;
    }
    return legal;
  }
  // Profile-derived items, filtered to Champions-legal, or the generic common pool.
  function predictedItems(opp) {
    if (opp.megaEvolved) return [{ id: '', label: 'Mega Stone (consumed)' }];
    if (opp.revealed.item) return possibleItems(opp);
    const prof = setsProfile(opp.speciesId);
    if (prof && prof.items && prof.items.length) {
      const legal = prof.items.map(([id]) => id).filter((id) => Engine.isChampionsItem(id));
      if (legal.length) return legal.slice(0, 4).map((id) => ({ id, label: Engine.item(id) ? Engine.item(id).name : id }));
    }
    return COMMON_ITEMS.slice();
  }

  /* Build resolved candidate combatants for this opponent. Uses the species'
   * competitive-set profile (spreads/abilities/items) when available, otherwise
   * falls back to generic bulk/offense archetypes.
   * role: 'defense' (we attack them) or 'offense' (they attack us).
   */
  function candidates(opp, role) {
    if (opp.revealedEVs && opp.revealed.nature) {
      const ab = possibleAbilities(opp)[0] || toID(effectiveDex(opp).abilities[0]);
      const set = baseSet(opp, opp.revealed.nature, opp.revealedEVs, ab, opp.revealed.item);
      return [{ combatant: applyHP(opp, Engine.resolve(set)), weight: 1, label: 'Known set', abilityId: ab, itemId: set.item }];
    }
    const eDex = effectiveDex(opp);
    const spreads = predictedSpreads(opp, eDex, role);
    const abils = predictedAbilities(opp);
    const items = predictedItems(opp);

    const out = [];
    for (const spread of spreads) {
      for (const ab of abils) {
        for (const it of items) {
          const set = baseSet(opp, spread.nature, spread.evs, ab, it.id);
          const c = applyHP(opp, Engine.resolve(set));
          out.push({
            combatant: c, weight: spread.weight || 0.6,
            label: (it.label || 'set'),
            abilityId: ab, itemId: it.id, itemMeta: it,
          });
        }
      }
    }
    return out;
  }

  function pickArchetypes(opp, role) {
    if (opp.revealed.nature) {
      // Respect revealed nature by using its implied role only.
      return ARCHETYPES.map((a) => ({ ...a, build: (dex) => ({ nature: opp.revealed.nature, evs: a.build(dex).evs }) }));
    }
    if (role === 'offense') return ARCHETYPES.filter((a) => a.id === 'offense');
    // defense role: bulk archetypes + a neutral to bracket the range
    return ARCHETYPES.filter((a) => a.id !== 'offense');
  }

  function baseSet(opp, nature, evs, ability, item) {
    return {
      species: effectiveSpeciesId(opp), level: opp.level, nature, evs,
      ability, item: item || '', teraType: opp.revealed.teraType || null,
      moves: opp.knownMoves.slice(),
      boosts: Object.assign({}, opp.boosts),
      status: opp.status,
      curHP: null,
    };
  }

  // Apply the opponent's known current-HP% to a freshly resolved candidate.
  function applyHP(opp, combatant) {
    if (opp.curHPpct != null && opp.curHPpct < 100) {
      combatant.curHP = Math.max(1, Math.round((combatant.maxHP * opp.curHPpct) / 100));
    }
    return combatant;
  }

  // Convenience summary of what's still unknown, for the UI.
  function summary(opp) {
    const abils = possibleAbilities(opp);
    return {
      species: effectiveDex(opp).name,
      mega: opp.megaEvolved,
      ability: abils.length === 1 ? Engine.ability(abils[0])?.name || abils[0] : abils.map((a) => Engine.ability(a)?.name || a),
      item: opp.megaEvolved ? 'Mega Stone' : (opp.revealed.item ? (opp.revealed.item === 'none' ? 'None' : Engine.item(opp.revealed.item)?.name) : 'unknown'),
      knownMoves: opp.knownMoves.map((m) => Engine.move(m)?.name || m),
      likelyMoves: likelyMoves(opp, 6),
    };
  }

  Engine.Opponent = {
    create: createOpponent, revealAbility, revealItem, revealTera, addMove, boundSpeed,
    megaEvolve, effectiveSpeciesId, effectiveDex,
    possibleAbilities, possibleItems, candidates, summary,
    likelyMoves, setsProfile, predictedItems, predictedAbilities,
    COMMON_ITEMS, ARCHETYPES,
  };
