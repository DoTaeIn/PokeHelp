/* Type effectiveness. Attaches to the shared Engine object. */
import { Engine } from './core.js';
import { GAME_DATA } from '../data/index.js';
const D = () => GAME_DATA;

  // Multiplier of a single attacking type vs a single defending type.
  function typeMult(atkType, defType) {
    const chart = D().typechart[atkType];
    if (!chart) return 1;
    const m = chart[defType];
    return m === undefined ? 1 : m;
  }

  // Effectiveness of an attacking type vs a Pokemon with 1-2 defending types.
  // defTypes: array like ['Dragon','Ground']. Returns product multiplier.
  function effectiveness(atkType, defTypes) {
    let mult = 1;
    for (const t of defTypes) mult *= typeMult(atkType, t);
    return mult;
  }

  // Human label for an effectiveness multiplier.
  function effLabel(mult) {
    if (mult === 0) return 'No effect';
    if (mult >= 4) return '4× super effective';
    if (mult > 1) return '2× super effective';
    if (mult === 1) return 'Neutral';
    if (mult <= 0.25) return '¼× resisted';
    return '½× resisted';
  }

  // Full defensive profile for a set of types: {atkType: multiplier} for all types.
  function defensiveProfile(defTypes) {
    const out = {};
    for (const atk of D().types) out[atk] = effectiveness(atk, defTypes);
    return out;
  }

  Engine.typeMult = typeMult;
  Engine.effectiveness = effectiveness;
  Engine.effLabel = effLabel;
  Engine.defensiveProfile = defensiveProfile;
