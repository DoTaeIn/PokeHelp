/* Recommendation engine. Depends on Engine (damage, uncertainty). */
import { Engine } from './core.js';
const O = () => Engine.Opponent;

  // Effective in-battle Speed of a resolved combatant (paralysis, scarf, tailwind).
  function effSpeed(c, field) {
    let spe = c.stats.spe * Engine.stageMult(c.boosts.spe || 0);
    if (c.status === 'par' && c.abilityId !== 'quickfeet') spe *= 0.5;
    if (c.itemId === 'choicescarf') spe *= 1.5;
    if (field && field.myTailwind) spe *= 2;
    return Math.floor(spe);
  }

  // Opponent plausible speed window (actual stat), honoring any inferred bounds.
  function oppSpeedRange(opp, field) {
    const lvl = opp.level;
    const sid = O().effectiveSpeciesId(opp);
    // fast: max speed, positive nature, optional scarf
    const fastSet = { species: sid, level: lvl, nature: 'Timid', evs: { spe: 252 } };
    let fast = Engine.computeStats(fastSet).spe;
    // A Mega'd mon can't also hold a Choice Scarf (stone is its item).
    const canScarf = !opp.megaEvolved && (!opp.revealed.item || opp.revealed.item === 'choicescarf');
    if (canScarf) fast = Math.floor(fast * 1.5);
    if (field && field.oppTailwind) fast *= 2;
    // slow: 0 speed EVs, neutral (or could be negative, but keep neutral)
    const slowSet = { species: sid, level: lvl, nature: 'Serious', evs: {} };
    let slow = Engine.computeStats(slowSet).spe;
    let min = slow, max = fast;
    if (opp.speedBounds.min != null) min = Math.max(min, opp.speedBounds.min);
    if (opp.speedBounds.max != null) max = Math.min(max, opp.speedBounds.max);
    return { min, max };
  }

  // Verdict comparing my speed to opponent's plausible window.
  function speedVerdict(mySpeed, oppRange) {
    if (mySpeed > oppRange.max) return { order: 'faster', text: 'You outspeed' };
    if (mySpeed < oppRange.min) return { order: 'slower', text: 'You are outsped' };
    return { order: 'unknown', text: 'Speed depends on their spread/item' };
  }

  // Evaluate one of my moves against the opponent's defensive candidate spreads.
  function evalMove(myActive, opp, move, field) {
    const cands = O().candidates(opp, 'defense');
    const results = cands.map((cd) => ({ cd, r: Engine.calc(myActive, cd.combatant, move, field, {}) }));
    // Aggregate damage across candidates (weighted).
    let wsum = 0, minPct = Infinity, maxPct = -Infinity, koWeighted = 0, immune = 0;
    const warnings = new Set();
    const immuneAbilities = new Set();
    for (const { cd, r } of results) {
      wsum += cd.weight;
      if (r.isStatus) { minPct = maxPct = 0; continue; }
      if (r.effectiveness === 0) {
        immune += cd.weight;
        if (r.immuneReason) immuneAbilities.add(r.immuneReason);
        continue;
      }
      minPct = Math.min(minPct, r.pct[0]);
      maxPct = Math.max(maxPct, r.pct[1]);
      koWeighted += cd.weight * r.ko.ohko;
      if (cd.abilityId === 'multiscale' && r.effectiveness > 0) warnings.add('Multiscale halves this at full HP');
    }
    const immuneChance = immune / wsum;
    // Only warn about a *possible* ability immunity (some sets immune, some not).
    // If every candidate is immune, the reason line already says "No effect".
    if (immuneChance > 0 && immuneChance < 0.99) {
      for (const ab of immuneAbilities) warnings.add('Blocked if it has ' + ab);
    }
    // Focus Sash caveat: if unrevealed and target at full HP, OHKO not guaranteed.
    const canSash = !opp.revealed.item || opp.revealed.item === 'focussash';
    if (canSash && opp.curHPpct >= 100 && koWeighted / wsum > 0.5) warnings.add('Focus Sash could let it survive with 1 HP');

    const moveObj = typeof move === 'string' ? Engine.move(move) : move;
    return {
      type: 'move', name: moveObj.name, moveId: Engine.toID(moveObj.name),
      category: moveObj.category, priority: moveObj.priority || 0,
      isStatus: moveObj.category === 'Status',
      dmgPct: minPct === Infinity ? [0, 0] : [minPct, maxPct],
      koChance: koWeighted / wsum,
      immuneChance,
      warnings: [...warnings],
    };
  }

  // Estimate opponent's best-case damage to my active (their offense spreads).
  function incomingThreat(myActive, opp, field) {
    const cands = O().candidates(opp, 'offense');
    let worst = { pct: [0, 0], koChance: 0, name: null };
    // Which moves to test: known damaging moves first. If none revealed, use the
    // species' predicted moves from its competitive-set profile; failing that,
    // fall back to generic STAB proxies.
    let testMoves = opp.knownMoves.filter((m) => { const mv = Engine.move(m); return mv && mv.category !== 'Status'; });
    let proxy = false;
    if (!testMoves.length) {
      const predicted = O().likelyMoves(opp, 8)
        .map((p) => Engine.move(p.id))
        .filter((mv) => mv && mv.category !== 'Status' && (typeof mv.basePower === 'number' ? mv.basePower : 0) > 0);
      if (predicted.length) { testMoves = predicted; proxy = true; }
      else {
        proxy = true;
        const eDex = O().effectiveDex(opp);
        testMoves = eDex.types.map((t) => proxyMove(t, eDex));
      }
    }
    for (const cd of cands) {
      for (const mv of testMoves) {
        const r = Engine.calc(cd.combatant, myActive, mv, oppField(field), {});
        if (r.isStatus || r.effectiveness === 0) continue;
        if (r.pct[1] > worst.pct[1]) worst = { pct: r.pct, koChance: r.ko.ohko, name: (typeof mv === 'string' ? Engine.move(mv).name : mv.name) };
      }
    }
    worst.proxy = proxy;
    return worst;
  }

  // A synthetic STAB move of a type, ~90 BP, matching the mon's better attacking stat.
  function proxyMove(type, dex) {
    const physical = dex.baseStats.atk >= dex.baseStats.spa;
    return { name: type + ' STAB (est.)', type, category: physical ? 'Physical' : 'Special', basePower: 90, priority: 0, flags: {} };
  }
  function oppField(field) { // flip side-specific conditions for opponent attacking
    return Object.assign({}, field, { reflect: field && field.myReflect, lightscreen: field && field.myLightScreen, auroraveil: field && field.myAuroraVeil });
  }

  /* Main entry. Returns ranked actions with reasoning.
   * ctx = { myActive: resolvedSet, bench: [resolvedSet...], opp: opponentModel, field }
   */
  function analyze(ctx) {
    const { myActive, opp, field } = ctx;
    const bench = ctx.bench || [];
    const mySpeed = effSpeed(myActive, field);
    const oppRange = oppSpeedRange(opp, field);
    const sv = speedVerdict(mySpeed, oppRange);
    const threat = incomingThreat(myActive, opp, field);

    const actions = [];

    // --- Score my moves ---
    for (const mvId of (myActive.raw.moves || [])) {
      const mv = Engine.move(mvId);
      if (!mv) continue;
      if (mv.category === 'Status') {
        actions.push(scoreStatusMove(mv, sv, threat));
        continue;
      }
      const em = evalMove(myActive, opp, mv, field);
      actions.push(scoreDamageMove(em, sv, threat, opp));
    }

    // --- Score switches ---
    for (const b of bench) {
      if (!b || b.curHP <= 0) continue;
      actions.push(scoreSwitch(b, opp, field));
    }

    actions.sort((a, b) => b.score - a.score);
    return {
      speed: { mySpeed, oppRange, verdict: sv },
      threat,
      opponent: O().summary(opp),
      actions,
      best: actions[0] || null,
    };
  }

  function firstStrike(priority, sv) {
    if (priority > 0) return 1;
    if (sv.order === 'faster') return 1;
    if (sv.order === 'unknown') return 0.5;
    return 0; // slower
  }

  function scoreDamageMove(em, sv, threat, opp) {
    const fs = firstStrike(em.priority, sv);
    const ko = em.koChance * (1 - em.immuneChance);
    const dmgFrac = (em.dmgPct[1] / 100) * (1 - em.immuneChance);
    // If I KO and strike first, I take no damage back. If slower, opponent may KO me.
    let score = 0;
    score += 100 * ko * (fs === 1 ? 1 : fs === 0.5 ? 0.8 : 0.6);
    score += 45 * dmgFrac * (1 - ko);
    // Penalize risk: they can KO me and I don't KO first.
    if (threat.koChance > 0.5 && !(ko > 0.5 && fs > 0)) score -= 30 * threat.koChance;
    // Penalize immunity risk heavily.
    score -= 60 * em.immuneChance;
    if (em.priority > 0 && ko > 0.5) score += 10; // reliable priority KO
    const reason = buildMoveReason(em, sv, ko, threat);
    return { ...em, firstStrike: fs, score: round1(score), reason };
  }

  function scoreStatusMove(mv, sv, threat) {
    // Modest baseline; setup/status is situational. Slightly better if we're safe.
    let score = 18;
    if (threat.koChance > 0.5) score -= 10; // risky to set up into a KO threat
    const setup = /(Swords Dance|Nasty Plot|Dragon Dance|Calm Mind|Bulk Up|Quiver Dance|Shell Smash|Iron Defense|Agility)/i.test(mv.name);
    if (setup && threat.pct[1] < 45) score += 22;
    const hazard = /(Stealth Rock|Spikes|Toxic Spikes|Sticky Web)/i.test(mv.name);
    if (hazard) score += 8;
    return {
      type: 'move', name: mv.name, moveId: Engine.toID(mv.name), category: 'Status',
      isStatus: true, priority: mv.priority || 0, dmgPct: [0, 0], koChance: 0, immuneChance: 0,
      warnings: [], score: round1(score),
      reason: setup ? 'Setup move — good only if you can survive the turn.' : (mv.shortDesc || 'Status move.'),
    };
  }

  function scoreSwitch(b, opp, field) {
    // Defensive safety of the incoming mon + its offensive pressure.
    const incoming = incomingThreat(b, opp, field);
    // Best damage this bench mon does with its own moves.
    let bestOut = 0, bestKO = 0;
    for (const mvId of (b.raw.moves || [])) {
      const mv = Engine.move(mvId);
      if (!mv || mv.category === 'Status') continue;
      const em = evalMove(b, opp, mv, field);
      bestOut = Math.max(bestOut, em.dmgPct[1]);
      bestKO = Math.max(bestKO, em.koChance);
    }
    let score = 0;
    score += 25 * (1 - Math.min(1, incoming.pct[1] / 100)); // rewards resisting their hits
    score += 30 * bestKO + 15 * (bestOut / 100);
    score -= 12; // switching cost: gives opponent a free turn
    if (incoming.koChance > 0.6) score -= 25; // switching into a likely KO is bad
    const reason = `Takes ~${incoming.pct[0]}–${incoming.pct[1]}% from ${incoming.name || 'their attack'}; ` +
      `hits back for up to ${Math.round(bestOut)}%${bestKO > 0.5 ? ' (likely KO)' : ''}.`;
    return { type: 'switch', name: b.species, dmgPct: [0, 0], koChance: bestKO, incoming,
      warnings: incoming.proxy ? ['Threat estimated (their moves unknown)'] : [], score: round1(score), reason };
  }

  function buildMoveReason(em, sv, ko, threat) {
    const parts = [];
    if (em.immuneChance >= 0.99) parts.push('No effect on this target.');
    else {
      parts.push(`${em.dmgPct[0]}–${em.dmgPct[1]}%` + (ko > 0.99 ? ', guaranteed KO' : ko > 0.5 ? `, ~${Math.round(ko * 100)}% KO` : ''));
      parts.push(em.priority > 0 ? 'moves first (priority)' : sv.text.toLowerCase());
      if (threat.koChance > 0.5 && sv.order === 'slower') parts.push('⚠ they may KO you first');
    }
    return parts.join(' · ');
  }

  const round1 = (x) => Math.round(x * 10) / 10;

  Engine.Recommend = { analyze, effSpeed, oppSpeedRange, speedVerdict, incomingThreat };
