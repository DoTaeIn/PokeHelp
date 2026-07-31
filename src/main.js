/* Pochamps UI. */
import './style.css';
import { Engine as E } from './engine/index.js';
import { GAME_DATA as D, I18N_KO, LEARNSETS } from './data/index.js';

(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };

  const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
  const STAGE_KEYS = ['atk', 'def', 'spa', 'spd', 'spe'];
  const STATUSES = [['', 'Healthy'], ['brn', 'Burn'], ['par', 'Paralysis'], ['psn', 'Poison'], ['tox', 'Bad poison'], ['slp', 'Sleep'], ['frz', 'Freeze']];

  // ---------- persisted setup state ----------
  const store = {
    load() { try { return JSON.parse(localStorage.getItem('pochamps') || 'null'); } catch { return null; } },
    save(s) { localStorage.setItem('pochamps', JSON.stringify(s)); },
  };
  function blankSet() { return { species: '', level: 50, ability: '', item: '', nature: 'Serious', evs: {}, moves: ['', '', '', ''] }; }
  let setup = store.load() || { myTeam: [blankSet(), blankSet(), blankSet()], oppTeam: [{ species: '', level: 50 }, { species: '', level: 50 }, { species: '', level: 50 }] };

  // ---------- battle runtime state ----------
  let battle = null;

  // ================= datalists =================
  function fillDatalist(id, names) {
    const dl = $(id);
    dl.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const n of names) { const o = document.createElement('option'); o.value = n; frag.appendChild(o); }
    dl.appendChild(frag);
  }
  // ================= i18n =================
  const LANG = { cur: localStorage.getItem('pochamps_lang') || 'en' };
  const KO = () => I18N_KO || { species: {}, moves: {}, abilities: {}, items: {} };
  const DATAKEY = { species: 'pokedex', moves: 'moves', abilities: 'abilities', items: 'items' };
  const TYPE_KO = { Normal: '노멀', Fire: '불꽃', Water: '물', Electric: '전기', Grass: '풀', Ice: '얼음',
    Fighting: '격투', Poison: '독', Ground: '땅', Flying: '비행', Psychic: '에스퍼', Bug: '벌레', Rock: '바위',
    Ghost: '고스트', Dragon: '드래곤', Dark: '악', Steel: '강철', Fairy: '페어리' };

  // UI-chrome strings (keyed by data-i18n / t() key).
  const UI_KO = {
    'subtitle': '배틀 어드바이저 · 싱글 · 메가진화',
    'nav.setup': '1 · 팀 구성', 'nav.battle': '2 · 배틀',
    'setup.myTeam': '내 팀 (최대 6마리 — 3마리 출전)',
    'setup.oppTeam': '상대 팀 (포켓몬만 입력 — 나머지는 배틀 중 파악)',
    'setup.megaHint': '메가스톤을 지니게 하면 배틀 중 메가진화할 수 있습니다.',
    'setup.oppHint': '상대의 도구·특성·기술은 아직 모릅니다. 포켓몬만 입력하세요. 최대 6마리 (3마리 출전).',
    'setup.save': '팀 저장', 'setup.start': '배틀 시작 →',
    'battle.myActive': '내 포켓몬', 'battle.oppActive': '상대 포켓몬', 'battle.field': '⚙ 필드',
    'battle.weather': '날씨', 'battle.terrain': '필드', 'battle.recs': '🎯 추천 행동',
    'battle.logTitle': '📝 상대의 행동 기록', 'battle.logHint': '기록할 때마다 위의 조언이 정확해집니다.',
    'battle.usedMove': '상대가 사용한 기술', 'battle.abilityRevealed': '드러난 특성',
    'battle.itemRevealed': '드러난 도구', 'battle.record': '기록', 'battle.noItem': '상대: 도구 없음',
    // dynamic labels
    'Pokémon': '포켓몬', 'Level': '레벨', 'Ability': '특성', 'Item': '도구', 'Nature': '성격',
    'Moves': '기술', 'HP': 'HP', 'HP %': 'HP %', 'Boosts': '랭크', 'Status': '상태',
    'Mark fainted': '기절 처리', 'Revive': '되살리기', '⚡ Mega Evolve': '⚡ 메가진화',
    '⚡ Mega Evolved': '⚡ 메가진화함', 'Speed': '스피드', 'Incoming threat': '받는 위협',
    'Likely': '예상 기술', 'BEST': '최선', 'move': '기술', 'switch': '교체', 'status': '변화',
    'physical': '물리', 'special': '특수', 'score': '점수',
    'You outspeed': '내가 선공', 'You are outsped': '내가 후공', 'Speed depends on their spread/item': '스피드는 상대 노력치/도구에 따라 다름',
    'EVs (hp / atk / def / spa / spd / spe)': '노력치 (HP/공격/방어/특공/특방/스피드)',
    '+ add your Pokémon': '+ 내 포켓몬 추가', '+ add opponent Pokémon': '+ 상대 포켓몬 추가',
    'No item': '도구 없음', 'guaranteed KO': '확정 쓰러뜨림',
    'Opp Mega': '상대 메가진화', 'Mega Stone': '메가스톤', 'None': '없음',
    'can KO you': '나를 쓰러뜨릴 수 있음', 'est.': '추정',
    'Pick an active Pokémon.': '출전 포켓몬을 선택하세요.', 'No actions available.': '가능한 행동이 없습니다.',
    'Nothing logged yet.': '아직 기록이 없습니다.', 'Saved.': '저장됨.',
    'Unknown move': '알 수 없는 기술', 'Unknown ability': '알 수 없는 특성', 'Unknown item': '알 수 없는 도구',
    'Healthy': '정상', 'Burn': '화상', 'Paralysis': '마비', 'Poison': '독', 'Bad poison': '맹독', 'Sleep': '잠듦', 'Freeze': '얼음',
    'Add at least one valid Pokémon on each side.': '양쪽에 유효한 포켓몬을 최소 1마리씩 입력하세요.',
    'Status move.': '변화 기술.',
    // weather / terrain option labels
    'w.none': '없음', 'w.rain': '비', 'w.sun': '쨍쨍햇살', 'w.sand': '모래바람', 'w.snow': '싸라기눈',
    'tr.electric': '일렉트릭필드', 'tr.grassy': '그래스필드', 'tr.psychic': '사이코필드', 'tr.misty': '미스트필드',
    'side.you': '나', 'side.them': '상대',
    'battle.myMove': '내 기술', 'battle.result': '결과', 'battle.succeeded': '성공', 'battle.failed': '빗나감/실패',
    'battle.saveFight': '💾 배틀 기록 저장', '(missed/failed)': '(빗나감/실패)', 'Delete': '삭제',
    'Bring 3': '출전 3마리 선택',
    'picker.title': '포켓몬 선택', 'picker.search': '이름 검색…', 'All': '전체', 'No matches.': '결과 없음.',
    'picker.hint': '팁: 타입을 2개 고르면 복합 타입 포켓몬을 찾을 수 있어요 (예: 드래곤 + 땅 = 한카리아스).',
  };
  const STAT_KO = { atk: '공격', def: '방어', spa: '특공', spd: '특방', spe: '스피드' };
  function locStat(k) { return LANG.cur === 'ko' && STAT_KO[k] ? STAT_KO[k] : k.toUpperCase(); }
  function t(s) { return LANG.cur === 'ko' && UI_KO[s] != null ? UI_KO[s] : s; }

  // Korean nature names (value stays English internally).
  const NATURE_KO = { Hardy: '노력', Lonely: '외로움', Brave: '용감', Adamant: '고집', Naughty: '개구쟁이',
    Bold: '대담', Docile: '온순', Relaxed: '무사태평', Impish: '장난꾸러기', Lax: '촐랑', Timid: '겁쟁이',
    Hasty: '성급', Serious: '성실', Jolly: '명랑', Naive: '천진난만', Modest: '조심', Mild: '의젓',
    Quiet: '냉정', Bashful: '수줍음', Rash: '덜렁', Calm: '차분', Gentle: '얌전', Sassy: '건방',
    Careful: '신중', Quirky: '변덕' };
  function locNature(n) { return LANG.cur === 'ko' && NATURE_KO[n] ? NATURE_KO[n] : n; }

  // Short Korean effect text for common non-setup status moves (fallback: shortDesc).
  const STATUS_DESC_KO = {
    roost: 'HP를 50% 회복.', recover: 'HP를 50% 회복.', softboiled: 'HP를 50% 회복.', slackoff: 'HP를 50% 회복.',
    milkdrink: 'HP를 50% 회복.', synthesis: 'HP 회복(날씨에 따라).', moonlight: 'HP 회복(날씨에 따라).', morningsun: 'HP 회복(날씨에 따라).',
    willowisp: '대상을 화상 상태로.', thunderwave: '대상을 마비 상태로.', toxic: '대상을 맹독 상태로.', spore: '대상을 잠듦 상태로.', sleeppowder: '대상을 잠듦 상태로.',
    stealthrock: '상대 필드에 스텔스록 설치.', spikes: '상대 필드에 압정 설치.', toxicspikes: '상대 필드에 독압정 설치.', stickyweb: '상대 필드에 끈적끈적네트 설치.',
    protect: '이 턴의 공격을 막음.', detect: '이 턴의 공격을 막음.', substitute: 'HP 25%로 대타를 만듦.', taunt: '상대가 변화 기술을 못 쓰게 함.',
    defog: '필드의 장애물/랭크 제거.', rapidspin: '자신 쪽 장애물 제거 + 스피드 상승.', leechseed: '매턴 상대 HP를 흡수.', trick: '도구를 바꿔치기.', encore: '상대가 같은 기술만 반복하게 함.',
    haze: '모든 랭크 변화를 초기화.', whirlwind: '상대를 강제 교체.', roar: '상대를 강제 교체.', wish: '다음 턴에 HP 회복.', healbell: '팀의 상태이상 회복.', aromatherapy: '팀의 상태이상 회복.',
  };
  function statusReason(a) {
    if (a.blocked) return locReason(a.reason || '');   // show why it won't work, not the generic effect
    if (LANG.cur === 'ko' && a.moveId && STATUS_DESC_KO[a.moveId]) return STATUS_DESC_KO[a.moveId];
    return locReason(a.reason || '');
  }

  // Phrase replacements for engine-generated reason/warning sentences (Korean).
  // Applied in order; numbers and proper nouns are left intact.
  const PHRASE_KO = [
    ['Setup move — good only if you can survive the turn.', '랭크업 기술 — 이 턴을 버틸 수 있을 때만 사용.'],
    ['Already at max boost — cannot raise further.', '이미 랭크 최대 — 더 못 올림.'],
    ['Target already has a status condition.', '상대가 이미 상태이상.'],
    ['Grass types are immune to powder moves.', '풀 타입은 가루 기술 무효.'],
    ['Fire types cannot be burned.', '불꽃 타입은 화상 무효.'],
    ['Poison/Steel types cannot be poisoned.', '독/강철 타입은 독 무효.'],
    ['Electric types cannot be paralyzed.', '전기 타입은 마비 무효.'],
    ['No effect on this target.', '이 대상에게 효과 없음.'],
    ['Threat estimated (their moves unknown)', '위협은 추정치 (상대 기술 미확인)'],
    ['Focus Sash could let it survive with 1 HP', '기합의띠로 HP 1 남기고 버틸 수 있음'],
    ['Multiscale halves this at full HP', '멀티스케일로 풀피일 때 피해 절반'],
    ['they may KO you first', '상대가 먼저 쓰러뜨릴 수 있음'],
    ['moves first (priority)', '선공 (우선도)'],
    ['speed depends on their spread/item', '스피드는 상대 노력치/도구에 따라 다름'],
    ['you outspeed', '내가 선공'],
    ['you are outsped', '내가 후공'],
    ['guaranteed KO', '확정 쓰러뜨림'],
    ['Takes ~', '피해 ~'],
    ['; hits back for up to ', ' · 반격 최대 '],
    ['% from ', '% ← '],
    ['(likely KO)', '(쓰러뜨림 유력)'],
    ['Blocked if it has ', '다음 특성이면 무효: '],
    ['Burns the target.', '대상을 화상 상태로.'],
    ['Shares HP of user and target equally.', '서로의 HP를 균등하게 나눔.'],
    [' KO', ' 쓰러뜨림'],
  ];
  function locReason(str) {
    if (LANG.cur !== 'ko' || !str) return str;
    let s = str;
    for (const [en, ko] of PHRASE_KO) s = s.split(en).join(ko);
    return s;
  }

  // English canonical name of an id for a kind.
  function engName(kind, id) { const r = D[DATAKEY[kind]] && D[DATAKEY[kind]][E.toID(id)]; return r ? r.name : null; }
  // Localized display name for an id (or English name) of a kind.
  function loc(kind, idOrName) {
    const id = E.toID(idOrName);
    if (LANG.cur === 'ko') { const k = KO()[kind]; if (k && k[id]) return k[id]; }
    return engName(kind, id) || idOrName || '';
  }
  function locType(tp) { return LANG.cur === 'ko' && TYPE_KO[tp] ? TYPE_KO[tp] : tp; }

  // Reverse maps (Korean name -> id) built lazily per kind.
  const _koRev = {};
  function koRev(kind) {
    if (_koRev[kind]) return _koRev[kind];
    const m = {}; const k = KO()[kind] || {};
    for (const id in k) m[k[id]] = id;
    return (_koRev[kind] = m);
  }
  // Resolve a user-typed name (English or Korean) to the canonical English name.
  function resolveInput(kind, str) {
    const s = (str || '').trim(); if (!s) return '';
    const id = E.toID(s);
    if (D[DATAKEY[kind]][id]) return D[DATAKEY[kind]][id].name; // English match
    const koId = koRev(kind)[s];                                 // exact Korean match
    if (koId && D[DATAKEY[kind]][koId]) return D[DATAKEY[kind]][koId].name;
    return s; // leave unresolved
  }

  function localizedNames(kind, ids) { return ids.map((id) => loc(kind, id)).sort(); }

  function initData() {
    const species = Object.keys(D.pokedex);
    const moves = Object.keys(D.moves);
    const abilities = Object.keys(D.abilities);
    const itemNames = E.championsItemNames(); // English names of legal items
    const itemIds = itemNames.map((n) => E.toID(n));
    fillDatalist('speciesList', localizedNames('species', species));
    fillDatalist('moveList', localizedNames('moves', moves));
    fillDatalist('itemList', localizedNames('items', itemIds));
    fillDatalist('abilityList', localizedNames('abilities', abilities));
  }

  // Apply translations to static [data-i18n] elements. The original HTML text is
  // the English copy; we stash it once so English mode can restore it (t(key)
  // would otherwise return the key itself, since keys aren't English strings).
  function applyStaticI18n() {
    document.querySelectorAll('[data-i18n]').forEach((n) => {
      if (n.dataset.en == null) n.dataset.en = n.textContent;
      const key = n.getAttribute('data-i18n');
      n.textContent = LANG.cur === 'ko' && UI_KO[key] != null ? UI_KO[key] : n.dataset.en;
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((n) => {
      if (n.dataset.enPh == null) n.dataset.enPh = n.getAttribute('placeholder') || '';
      const key = n.getAttribute('data-i18n-ph');
      n.setAttribute('placeholder', LANG.cur === 'ko' && UI_KO[key] != null ? UI_KO[key] : n.dataset.enPh);
    });
    document.documentElement.lang = LANG.cur;
  }

  // ================= sprites =================
  // Pokémon Showdown gen-5 sprites: base species use the plain id (e.g. "garchomp",
  // "kommoo"); formes use base-forme (e.g. "rotom-wash", "charizard-megax").
  function spriteName(dex) {
    if (!dex) return '';
    if (dex.forme && dex.baseSpecies) return E.toID(dex.baseSpecies) + '-' + E.toID(dex.forme);
    return E.toID(dex.name);
  }
  const SPRITE_BASE = 'https://play.pokemonshowdown.com/sprites/gen5/';
  function spriteUrl(speciesId) { const dex = E.species(speciesId); return dex ? SPRITE_BASE + spriteName(dex) + '.png' : ''; }
  function spriteImg(speciesId, cls) {
    const img = el('img', cls || 'sprite');
    img.loading = 'lazy'; img.decoding = 'async'; img.alt = '';
    const url = spriteUrl(speciesId);
    if (url) { img.src = url; img.onerror = () => { img.style.visibility = 'hidden'; }; }
    else img.style.visibility = 'hidden';
    return img;
  }

  // ================= Pokémon picker =================
  let _pickerCb = null, _pickerList = null;
  const _pickerTypes = new Set(); // selected types; AND-combined (a dual-type must match all)
  function pickerSpecies() {
    if (_pickerList) return _pickerList;
    _pickerList = Object.values(D.pokedex).filter((p) => {
      if (/Mega|Primal|Gmax|Ultra|Totem/.test(p.forme || '')) return false; // battle-only / unusable
      if (p.isNonstandard && p.isNonstandard !== 'Past') return false;       // no CAP/Custom/Future
      return true;
    }).map((p) => ({ id: E.toID(p.name), dex: p }));
    return _pickerList;
  }
  function openPicker(cb) {
    _pickerCb = cb; _pickerTypes.clear();
    $('pickerSearch').value = '';
    buildTypeFilter();
    renderPickerGrid();
    $('pickerModal').classList.add('open');
    setTimeout(() => $('pickerSearch').focus(), 30);
  }
  function closePicker() { $('pickerModal').classList.remove('open'); _pickerCb = null; }
  function buildTypeFilter() {
    const wrap = $('pickerTypes'); wrap.innerHTML = '';
    const all = el('span', 'type-chip' + (_pickerTypes.size === 0 ? ' active' : ''), t('All'));
    all.onclick = () => { _pickerTypes.clear(); buildTypeFilter(); renderPickerGrid(); };
    wrap.appendChild(all);
    D.types.forEach((tp) => {
      const c = el('span', 'type-chip' + (_pickerTypes.has(tp) ? ' active' : ''), locType(tp));
      c.onclick = () => {
        if (_pickerTypes.has(tp)) _pickerTypes.delete(tp); else _pickerTypes.add(tp);
        buildTypeFilter(); renderPickerGrid();
      };
      wrap.appendChild(c);
    });
  }
  function renderPickerGrid() {
    const grid = $('pickerGrid'); grid.innerHTML = '';
    const q = $('pickerSearch').value.trim().toLowerCase();
    const qid = q.replace(/[^a-z0-9]/g, '');
    const list = pickerSpecies().filter(({ id, dex }) => {
      for (const tp of _pickerTypes) { if (!dex.types.includes(tp)) return false; } // AND across selected types
      if (!q) return true;
      const en = dex.name.toLowerCase();
      const ko = (KO().species[id] || '');
      return en.includes(q) || ko.includes(q) || (qid && id.includes(qid));
    });
    $('pickerCount').textContent = list.length + '';
    if (!list.length) { grid.appendChild(el('div', 'picker-empty', t('No matches.'))); return; }
    const frag = document.createDocumentFragment();
    for (const { id, dex } of list.slice(0, 400)) {
      const cell = el('div', 'picker-cell');
      cell.appendChild(spriteImg(id, 'sprite'));
      cell.appendChild(el('div', 'nm', loc('species', id)));
      cell.appendChild(el('div', 'tp', dex.types.map(locType).join(' · ')));
      cell.onclick = () => { const cb = _pickerCb; closePicker(); if (cb) cb(dex.name); };
      frag.appendChild(cell);
    }
    grid.appendChild(frag);
    if (list.length > 400) grid.appendChild(el('div', 'picker-empty', '… ' + (list.length - 400) + '+'));
  }

  // A species field: thumbnail + name input + browse button.
  function speciesField(label, value, grow, onChange) {
    const wrap = el('div'); if (grow) wrap.style.flex = String(grow);
    wrap.appendChild(labelEl(label));
    const row = el('div', 'species-row');
    row.appendChild(spriteImg(value, 'sprite-sm'));
    const input = nameInput('species', value, onChange);
    row.appendChild(input);
    const browse = el('button', 'mini ghost browse-btn', '🔍'); browse.type = 'button';
    browse.onclick = () => openPicker((name) => onChange(name));
    row.appendChild(browse);
    wrap.appendChild(row);
    return wrap;
  }

  // ================= SETUP: my team =================
  function renderMyTeam() {
    const wrap = $('myTeam'); wrap.innerHTML = '';
    setup.myTeam.forEach((s, i) => wrap.appendChild(myTeamSlot(s, i)));
    if (setup.myTeam.length < 6) {
      const add = el('button', 'mini ghost', t('+ add your Pokémon'));
      add.onclick = () => { setup.myTeam.push(blankSet()); renderMyTeam(); };
      wrap.appendChild(add);
    }
  }
  function myTeamSlot(s, i) {
    const box = el('div', 'slot');
    // Row 1: species + level (+ remove)
    const r1 = el('div', 'row');
    r1.appendChild(speciesField(t('Pokémon') + ' ' + (i + 1), s.species, 3, (v) => { s.species = v; renderMyTeam(); }));
    r1.appendChild(field(t('Level'), numEl(s.level, (v) => (s.level = v | 0), 1, 100)));
    if (setup.myTeam.length > 1) {
      const rm = el('button', 'mini danger', '✕'); rm.title = 'Remove';
      rm.onclick = () => { setup.myTeam.splice(i, 1); renderMyTeam(); };
      const rmWrap = el('div'); rmWrap.style.flex = '0 0 auto'; rmWrap.appendChild(labelEl('&nbsp;')); rmWrap.appendChild(rm);
      r1.appendChild(rmWrap);
    }
    box.appendChild(r1);
    // Row 2: ability + item + nature
    const r2 = el('div', 'row');
    const abSel = abilitySelect(s);
    r2.appendChild(field(t('Ability'), abSel));
    r2.appendChild(field(t('Item'), nameInput('items', s.item, (v) => { s.item = v; refreshMegaHint(box, s); })));
    r2.appendChild(field(t('Nature'), natureSelect(s.nature, (v) => (s.nature = v))));
    box.appendChild(r2);
    const megaHint = el('div', 'small'); megaHint.dataset.role = 'megahint'; megaHint.style.margin = '0 0 6px';
    box.appendChild(megaHint); refreshMegaHint(box, s);
    // Row 3: EVs
    const evWrap = el('div');
    evWrap.appendChild(labelEl(t('EVs (hp / atk / def / spa / spd / spe)')));
    const evs = el('div', 'evs');
    STAT_KEYS.forEach((k) => {
      const inp = numEl(s.evs[k] || 0, (v) => (s.evs[k] = Math.max(0, Math.min(252, v | 0))), 0, 252);
      inp.title = k.toUpperCase();
      evs.appendChild(inp);
    });
    evWrap.appendChild(evs);
    box.appendChild(evWrap);
    // Row 4: moves
    const mvWrap = el('div'); mvWrap.style.marginTop = '10px';
    mvWrap.appendChild(labelEl(t('Moves')));
    // Restrict move autocomplete to what this species can actually learn (gen 9).
    const learn = s.species && LEARNSETS[E.toID(s.species)];
    let listId = 'moveList';
    if (learn && learn.length) {
      listId = 'ml-' + i;
      const dl = el('datalist'); dl.id = listId;
      for (const mid of learn) { const o = document.createElement('option'); o.value = loc('moves', mid); dl.appendChild(o); }
      box.appendChild(dl);
    }
    const m4 = el('div', 'moves4');
    for (let j = 0; j < 4; j++) m4.appendChild(nameInput('moves', s.moves[j] || '', (v) => (s.moves[j] = v), listId));
    mvWrap.appendChild(m4);
    box.appendChild(mvWrap);
    return box;
  }
  function abilityOptions(s) {
    const dex = E.species(s.species);
    return dex ? ['', ...dex.abilities] : [''];
  }
  // Ability <select> with English values but localized labels.
  function abilitySelect(s) {
    const sel = el('select'); sel.dataset.role = 'ability';
    fillAbilityOpts(sel, s);
    sel.addEventListener('change', () => (s.ability = sel.value));
    return sel;
  }
  function fillAbilityOpts(sel, s) {
    const opts = abilityOptions(s);
    if (!opts.includes(s.ability)) s.ability = opts[1] || '';
    sel.innerHTML = opts.map((o) => `<option value="${o}"${o === s.ability ? ' selected' : ''}>${o ? loc('abilities', o) : '—'}</option>`).join('');
  }
  function refreshAbilityOptions(box, s) {
    const sel = box.querySelector('select[data-role="ability"]');
    if (sel) fillAbilityOpts(sel, s);
  }
  function refreshMegaHint(box, s) {
    const hint = box.querySelector('[data-role="megahint"]');
    if (!hint) return;
    const sid = E.toID(s.species);
    if (!s.species || !E.canMega(sid)) { hint.textContent = ''; return; }
    const forme = E.megaFormeFor(sid, E.toID(s.item));
    if (forme) hint.innerHTML = '⚡ → <b>' + loc('species', forme) + '</b>';
    else {
      const stones = E.megaStonesFor(sid).map((x) => loc('items', x.stoneId)).filter(Boolean).join(' / ');
      hint.innerHTML = '⚡ ' + stones;
    }
  }

  // ================= SETUP: opponent team =================
  function renderOppTeam() {
    const wrap = $('oppTeam'); wrap.innerHTML = '';
    setup.oppTeam.forEach((o, i) => {
      const row = el('div', 'opp-slot');
      row.appendChild(speciesField(t('Pokémon') + ' ' + (i + 1), o.species, 2, (v) => { o.species = v; renderOppTeam(); }));
      row.appendChild(field(t('Level'), numEl(o.level || 50, (v) => (o.level = v | 0), 1, 100)));
      const rm = el('button', 'mini danger', '✕'); rm.title = 'Remove';
      rm.onclick = () => { setup.oppTeam.splice(i, 1); renderOppTeam(); };
      const rmWrap = el('div'); rmWrap.style.flex = '0 0 auto'; rmWrap.appendChild(labelEl('&nbsp;')); rmWrap.appendChild(rm);
      row.appendChild(rmWrap);
      wrap.appendChild(row);
    });
    if (setup.oppTeam.length < 6) {
      const add = el('button', 'mini ghost', t('+ add opponent Pokémon'));
      add.onclick = () => { setup.oppTeam.push({ species: '', level: 50 }); renderOppTeam(); };
      wrap.appendChild(add);
    }
  }

  // ================= form helpers =================
  function field(label, node, grow) { const d = el('div'); if (grow) d.style.flex = String(grow); d.appendChild(labelEl(label)); d.appendChild(node); return d; }
  function labelEl(txt) { const l = el('label', 'fld'); l.innerHTML = txt; return l; }
  function inputEl(val, listId, onChange) {
    const i = el('input'); i.value = val || ''; if (listId) i.setAttribute('list', listId);
    i.addEventListener('change', () => onChange(i.value.trim()));
    return i;
  }
  // Name input that shows the localized name, resolves typed English/Korean back
  // to the canonical English name, and uses the localized datalist.
  const LIST_FOR = { species: 'speciesList', moves: 'moveList', items: 'itemList', abilities: 'abilityList' };
  function nameInput(kind, val, onChange, listId) {
    const i = el('input'); i.setAttribute('list', listId || LIST_FOR[kind]);
    i.value = val ? loc(kind, val) : '';
    i.addEventListener('change', () => onChange(resolveInput(kind, i.value)));
    return i;
  }
  function numEl(val, onChange, min, max) {
    const i = el('input'); i.type = 'number'; i.value = val; if (min != null) i.min = min; if (max != null) i.max = max;
    i.addEventListener('change', () => onChange(+i.value));
    return i;
  }
  function selectEl(options, val, onChange) {
    const s = el('select');
    s.innerHTML = options.map((o) => `<option value="${o}"${o === val ? ' selected' : ''}>${o || '—'}</option>`).join('');
    s.addEventListener('change', () => onChange(s.value));
    return s;
  }
  // Nature <select> with English values but localized labels.
  function natureSelect(val, onChange) {
    const s = el('select');
    s.innerHTML = E.CHAMPIONS_NATURES.map((o) => `<option value="${o}"${o === val ? ' selected' : ''}>${locNature(o)}</option>`).join('');
    s.addEventListener('change', () => onChange(s.value));
    return s;
  }

  // ================= start battle =================
  function startBattle() {
    const myMons = setup.myTeam.filter((s) => s.species && E.species(s.species)).map((s) => {
      const r = E.resolve(normalizeSet(s));
      r.fainted = false;
      return r;
    });
    const oppMons = setup.oppTeam.filter((o) => o.species && E.species(o.species)).map((o) => E.Opponent.create(o.species, { level: o.level || 50 }));
    if (!myMons.length || !oppMons.length) { alert(t('Add at least one valid Pokémon on each side.')); return; }
    // Champions brings 3 of up to 6 — default the first 3 as brought; user tweaks.
    myMons.forEach((m, i) => (m.brought = i < 3));
    oppMons.forEach((o, i) => (o.brought = i < 3));
    battle = { format: 'singles', myMons, oppMons, myIdx: 0, oppIdx: 0, field: {}, log: [], megaUsedMine: false, megaUsedOpp: false };
    store.save(setup);
    showView('battle');
    renderBattle();
  }
  function normalizeSet(s) {
    return {
      species: s.species, level: s.level || 50, ability: s.ability, item: s.item,
      nature: s.nature || 'Serious', evs: s.evs || {},
      moves: (s.moves || []).filter(Boolean), mega: !!s.mega,
    };
  }

  // ================= BATTLE view =================
  function renderBattle() {
    normalizeActive();
    renderBring(battle.myMons, 'myBring', () => (battle.myIdx = firstBrought(battle.myMons)));
    renderBring(battle.oppMons, 'oppBring', () => (battle.oppIdx = firstBrought(battle.oppMons)));
    renderPickers();
    renderMyState();
    renderOppState();
    renderOppMega();
    renderLog();
    recompute();
  }

  // ---- "bring 3 of 6" team-preview selection ----
  function firstBrought(mons) {
    let i = mons.findIndex((m) => m.brought && !m.fainted);
    if (i < 0) i = mons.findIndex((m) => m.brought);
    return i < 0 ? 0 : i;
  }
  function normalizeActive() {
    if (!battle.myMons[battle.myIdx] || !battle.myMons[battle.myIdx].brought) battle.myIdx = firstBrought(battle.myMons);
    if (!battle.oppMons[battle.oppIdx] || !battle.oppMons[battle.oppIdx].brought) battle.oppIdx = firstBrought(battle.oppMons);
  }
  function renderBring(mons, containerId) {
    const c = $(containerId); c.innerHTML = '';
    if (mons.length <= 3) return; // nothing to choose
    const broughtCount = mons.filter((m) => m.brought).length;
    c.appendChild(el('div', 'small', t('Bring 3') + ` (${broughtCount}/3)`));
    const row = el('div', 'mon-pick');
    mons.forEach((m) => {
      const b = el('button', 'bring-chip' + (m.brought ? ' active' : ''));
      b.appendChild(spriteImg(m.speciesId, 'sprite-xs'));
      b.appendChild(el('span', null, loc('species', m.speciesId)));
      b.onclick = () => {
        if (!m.brought && broughtCount >= 3) return; // exactly 3 allowed
        m.brought = !m.brought;
        renderBattle();
      };
      row.appendChild(b);
    });
    c.appendChild(row);
  }

  // Opponent Mega-Evolve control, shown in the "log opponent actions" area.
  function renderOppMega() {
    const wrap = $('oppMegaWrap'); if (!wrap) return; wrap.innerHTML = '';
    const o = oppActive();
    if (o.megaEvolved) { wrap.appendChild(tag('⚡ ' + loc('species', E.Opponent.effectiveSpeciesId(o)))); return; }
    if (!E.canMega(o.speciesId)) return;
    const stones = E.megaStonesFor(o.speciesId);
    if (stones.length > 1) {
      // Dual-mega species (Charizard / Mewtwo): let the user pick which forme.
      const sel = el('select'); sel.style.width = 'auto';
      sel.innerHTML = '<option value="">— Mega —</option>' + stones.map((s) => `<option value="${s.formeId}">${loc('species', s.formeId)}</option>`).join('');
      const btn = el('button', 'mini primary', '⚡ ' + t('Opp Mega'));
      if (battle.megaUsedOpp) { btn.disabled = true; btn.style.opacity = .5; }
      btn.onclick = () => { if (!sel.value) return; doOppMega(sel.value); };
      wrap.appendChild(sel); wrap.appendChild(btn);
    } else {
      const btn = el('button', 'mini primary', '⚡ ' + t('Opp Mega') + ' → ' + loc('species', stones[0].formeId));
      if (battle.megaUsedOpp) { btn.disabled = true; btn.style.opacity = .5; }
      btn.onclick = () => doOppMega(stones[0].formeId);
      wrap.appendChild(btn);
    }
  }
  function doOppMega(formeId) {
    const o = oppActive();
    if (!E.Opponent.megaEvolve(o, formeId)) return;
    battle.megaUsedOpp = true;
    logEvent(loc('species', o.speciesId) + ' ⚡→ ' + loc('species', E.Opponent.effectiveSpeciesId(o)));
    renderBattle();
  }

  function pickButton(speciesId, active, fainted, onClick) {
    const b = el('button', (active ? 'active ' : '') + (fainted ? 'fainted' : ''));
    b.appendChild(spriteImg(speciesId, 'sprite-xs'));
    b.appendChild(el('span', null, loc('species', speciesId)));
    b.onclick = () => { if (!fainted) onClick(); };
    return b;
  }
  function renderPickers() {
    const mp = $('myPick'); mp.innerHTML = '';
    battle.myMons.forEach((m, i) => { if (m.brought) mp.appendChild(pickButton(m.speciesId, i === battle.myIdx, m.fainted, () => { battle.myIdx = i; renderBattle(); })); });
    const op = $('oppPick'); op.innerHTML = '';
    battle.oppMons.forEach((o, i) => { if (o.brought) op.appendChild(pickButton(E.Opponent.effectiveSpeciesId(o), i === battle.oppIdx, o.fainted, () => { battle.oppIdx = i; renderBattle(); })); });
  }

  function myActive() { return battle.myMons[battle.myIdx]; }
  function oppActive() { return battle.oppMons[battle.oppIdx]; }

  // Sprite + localized name (+ Mega tag) header for an active Pokémon panel.
  function monTitle(speciesId, isMega) {
    const d = el('div'); d.style.display = 'flex'; d.style.alignItems = 'center'; d.style.gap = '8px';
    d.appendChild(spriteImg(speciesId, 'sprite'));
    const nm = el('div');
    nm.innerHTML = '<b>' + loc('species', speciesId) + '</b>' + (isMega ? ' <span class="chip known">' + t('⚡ Mega Evolved') + '</span>' : '');
    d.appendChild(nm);
    return d;
  }

  function renderMyState() {
    const m = myActive(); const wrap = $('myState'); wrap.innerHTML = '';
    wrap.appendChild(monTitle(m.speciesId, m.isMega));
    wrap.appendChild(typeChips(m.types, null));
    // My own HP as an absolute number (I know it exactly in-game). Opponent stays %.
    wrap.appendChild(hpControlNum(m.curHP, m.maxHP, (hp) => { m.curHP = hp; recompute(); renderMyState(); }));
    wrap.appendChild(boostRow(m.boosts, () => recompute()));
    wrap.appendChild(statusRow(m.status, (v) => { m.status = v || null; recompute(); }));
    const btnRow = el('div'); btnRow.style.marginTop = '8px'; btnRow.style.display = 'flex'; btnRow.style.gap = '8px'; btnRow.style.flexWrap = 'wrap';
    // Mega Evolve toggle (if this mon holds a valid Mega Stone).
    const canMegaNow = !m.isMega && E.megaFormeFor(E.toID(m.raw.species), E.toID(m.raw.item));
    if (m.isMega) {
      btnRow.appendChild(tag(t('⚡ Mega Evolved')));
    } else if (canMegaNow) {
      const mb = el('button', 'mini primary', t('⚡ Mega Evolve'));
      if (battle.megaUsedMine) { mb.disabled = true; mb.style.opacity = .5; }
      mb.onclick = () => doMyMega();
      btnRow.appendChild(mb);
    }
    const faint = el('button', 'mini danger', m.fainted ? t('Revive') : t('Mark fainted'));
    faint.onclick = () => { m.fainted = !m.fainted; if (m.fainted) autoAdvanceMine(); renderBattle(); };
    btnRow.appendChild(faint);
    wrap.appendChild(btnRow);
  }
  function tag(txt) { const s = el('span', 'chip known', txt); return s; }

  // Re-resolve my active mon into its Mega forme, carrying over battle state.
  function doMyMega() {
    const i = battle.myIdx; const old = battle.myMons[i];
    const pct = old.curHP / old.maxHP;
    const megaSet = Object.assign({}, old.raw, { mega: true, curHP: null });
    const nu = E.resolve(megaSet);
    if (!nu || !nu.isMega) return;
    nu.curHP = Math.max(1, Math.round(nu.maxHP * pct));
    nu.boosts = old.boosts; nu.status = old.status; nu.fainted = old.fainted;
    battle.myMons[i] = nu;
    battle.megaUsedMine = true;
    logEvent(loc('species', old.speciesId) + ' ⚡→ ' + loc('species', nu.speciesId));
    renderBattle();
  }

  function renderOppState() {
    const o = oppActive(); const wrap = $('oppState'); wrap.innerHTML = '';
    const eid = E.Opponent.effectiveSpeciesId(o);
    const dex = E.Opponent.effectiveDex(o);
    wrap.appendChild(monTitle(eid, o.megaEvolved));
    wrap.appendChild(typeChips(dex.types, null));
    // known/unknown chips
    const info = el('div', 'chips');
    const ab = E.Opponent.possibleAbilities(o);
    const abTxt = t('Ability') + ': ' + ab.map((a) => loc('abilities', a)).join(' / ');
    info.appendChild(chip(abTxt, (o.megaEvolved || o.revealed.ability) ? 'known' : 'unknown'));
    if (o.megaEvolved) info.appendChild(chip(t('Item') + ': ' + t('Mega Stone'), 'known'));
    else info.appendChild(chip(t('Item') + ': ' + (o.revealed.item ? (o.revealed.item === 'none' ? t('None') : loc('items', o.revealed.item)) : '?'), o.revealed.item ? 'known' : 'unknown'));
    wrap.appendChild(info);
    if (o.knownMoves.length) {
      const mv = el('div', 'chips');
      o.knownMoves.forEach((mid) => mv.appendChild(chip(loc('moves', mid), 'known')));
      wrap.appendChild(mv);
    }
    // Predicted (likely) moves it hasn't revealed yet, from the sets database.
    const likely = E.Opponent.likelyMoves(o, 6);
    if (likely.length) {
      const lm = el('div', 'chips'); lm.appendChild(el('span', 'small', t('Likely') + ':'));
      likely.forEach((p) => lm.appendChild(chip(loc('moves', p.id), 'unknown')));
      wrap.appendChild(lm);
    }
    wrap.appendChild(hpControlPct(o.curHPpct, (p) => { o.curHPpct = p; recompute(); }));
    wrap.appendChild(boostRow(o.boosts, () => recompute()));
    wrap.appendChild(statusRow(o.status, (v) => { o.status = v || null; recompute(); }));
    const faint = el('button', 'mini danger', o.fainted ? t('Revive') : t('Mark fainted')); faint.style.marginTop = '8px';
    faint.onclick = () => { o.fainted = !o.fainted; if (o.fainted) autoAdvanceOpp(); renderBattle(); };
    wrap.appendChild(faint);
  }

  function typeChips(types) {
    const d = el('div', 'chips');
    types.forEach((tp) => d.appendChild(chip(locType(tp), 'known')));
    return d;
  }
  function chip(text, cls) { return el('span', 'chip ' + (cls || ''), text); }

  function hpControlNum(cur, max, onChange) {
    const d = el('div', 'statline');
    d.appendChild(el('span', 'lbl', 'HP'));
    const bar = el('div', 'hpbar'); const fill = el('div'); bar.appendChild(fill);
    const pct = Math.max(0, Math.min(100, (cur / max) * 100));
    fill.style.width = pct + '%'; bar.className = 'hpbar' + (pct < 20 ? ' low' : pct < 50 ? ' mid' : '');
    d.appendChild(bar);
    const inp = el('input'); inp.type = 'number'; inp.value = Math.round(cur); inp.min = 0; inp.max = max; inp.style.width = '70px';
    inp.addEventListener('change', () => onChange(Math.max(0, Math.min(max, +inp.value))));
    d.appendChild(inp); d.appendChild(el('span', 'small', '/ ' + max));
    return d;
  }
  function hpControlPct(pct, onChange) {
    const d = el('div', 'statline');
    d.appendChild(el('span', 'lbl', t('HP %')));
    const bar = el('div', 'hpbar'); const fill = el('div'); bar.appendChild(fill);
    fill.style.width = pct + '%'; bar.className = 'hpbar' + (pct < 20 ? ' low' : pct < 50 ? ' mid' : '');
    d.appendChild(bar);
    const inp = el('input'); inp.type = 'number'; inp.value = pct; inp.min = 0; inp.max = 100; inp.style.width = '70px';
    inp.addEventListener('change', () => onChange(Math.max(0, Math.min(100, +inp.value))));
    d.appendChild(inp); d.appendChild(el('span', 'small', '%'));
    return d;
  }
  function boostRow(boosts, onChange) {
    const d = el('div', 'statline');
    d.appendChild(el('span', 'lbl', t('Boosts')));
    const bs = el('div', 'boosts');
    STAGE_KEYS.forEach((k) => {
      const b = el('div', 'boost');
      b.appendChild(el('span', null, locStat(k)));
      const v = el('span', 'v', fmtStage(boosts[k] || 0));
      const btns = el('div', 'btns');
      const dn = el('button', 'mini', '−'); const up = el('button', 'mini', '+');
      dn.onclick = () => { boosts[k] = Math.max(-6, (boosts[k] || 0) - 1); v.textContent = fmtStage(boosts[k]); onChange(); };
      up.onclick = () => { boosts[k] = Math.min(6, (boosts[k] || 0) + 1); v.textContent = fmtStage(boosts[k]); onChange(); };
      btns.appendChild(dn); btns.appendChild(up);
      b.appendChild(v); b.appendChild(btns);
      bs.appendChild(b);
    });
    d.appendChild(bs);
    return d;
  }
  function fmtStage(n) { return n > 0 ? '+' + n : '' + n; }
  function statusRow(status, onChange) {
    const d = el('div', 'statline');
    d.appendChild(el('span', 'lbl', t('Status')));
    d.appendChild(selectEl(STATUSES.map((s) => s[0]), status || '', onChange));
    // relabel options
    const sel = d.querySelector('select');
    sel.innerHTML = STATUSES.map(([v, l]) => `<option value="${v}"${v === (status || '') ? ' selected' : ''}>${t(l)}</option>`).join('');
    return d;
  }

  function autoAdvanceMine() { const i = battle.myMons.findIndex((m) => m.brought && !m.fainted); if (i >= 0) battle.myIdx = i; }
  function autoAdvanceOpp() { const i = battle.oppMons.findIndex((o) => o.brought && !o.fainted); if (i >= 0) battle.oppIdx = i; }

  // ================= recommendations =================
  function readField() {
    battle.field.weather = $('fldWeather').value;
    battle.field.terrain = $('fldTerrain').value;
    return battle.field;
  }
  function recompute() {
    const m = myActive(); const o = oppActive();
    if (!m || !o || m.fainted) { $('recs').innerHTML = '<div class="empty">' + t('Pick an active Pokémon.') + '</div>'; return; }
    const bench = battle.myMons.filter((x, i) => i !== battle.myIdx && x.brought && !x.fainted);
    const res = E.Recommend.analyze({ myActive: m, bench, opp: o, field: readField() });
    renderVerdict(res);
    renderRecs(res);
  }
  function renderVerdict(res) {
    const v = $('verdict'); v.innerHTML = '';
    const sp = res.speed;
    v.appendChild(vbox(t('Speed'), `${t(sp.verdict.text)} <span class="small">(${sp.mySpeed} vs ${sp.oppRange.min}–${sp.oppRange.max})</span>`));
    const th = res.threat;
    const thName = th.name ? loc('moves', th.name) : '—';
    v.appendChild(vbox(t('Incoming threat'), `${thName}: <b>${th.pct[0]}–${th.pct[1]}%</b>${th.koChance > 0.5 ? ' ⚠ ' + t('can KO you') : ''}${th.proxy ? ' <span class="small">(' + t('est.') + ')</span>' : ''}`));
  }
  function vbox(label, html) { const d = el('div', 'v'); d.innerHTML = `<div class="small">${label}</div>${html}`; return d; }

  function renderRecs(res) {
    const wrap = $('recs'); wrap.innerHTML = '';
    if (!res.actions.length) { wrap.innerHTML = '<div class="empty">' + t('No actions available.') + '</div>'; return; }
    const maxScore = Math.max(1, ...res.actions.map((a) => a.score));
    res.actions.forEach((a, idx) => {
      const isBest = idx === 0 && a.score > 0;
      const r = el('div', 'rec' + (isBest ? ' best' : ''));
      if (isBest) r.appendChild(el('span', 'best-tag', t('BEST')));
      const top = el('div', 'top');
      const kind = a.type === 'switch' ? 'switch' : (a.isStatus ? 'status' : a.category?.toLowerCase());
      const label = a.type === 'switch' ? loc('species', a.name) : loc('moves', a.name);
      top.appendChild(el('div', 'name', `${a.type === 'switch' ? '⇄ ' : ''}${label}<span class="kind">${t(kind)}</span>`));
      top.appendChild(el('div', 'score', t('score') + ' ' + a.score));
      r.appendChild(top);
      const bar = el('div', 'bar'); const f = el('div'); f.style.width = Math.max(0, (a.score / maxScore) * 100) + '%'; bar.appendChild(f); r.appendChild(bar);
      r.appendChild(el('div', 'reason', reasonLine(a)));
      (a.warnings || []).forEach((w) => r.appendChild(el('div', 'warn', '⚠ ' + locWarning(w))));
      wrap.appendChild(r);
    });
  }
  // Localized reason for an action (handles status desc + embedded move names).
  function reasonLine(a) {
    if (a.isStatus) return statusReason(a);
    let s = locReason(a.reason || '');
    if (a.type === 'switch' && a.incoming && a.incoming.name) {
      s = s.split(a.incoming.name).join(loc('moves', a.incoming.name));
    }
    return s;
  }
  // Localize a warning string, including any embedded ability name.
  function locWarning(w) {
    let s = locReason(w);
    if (LANG.cur === 'ko') {
      const ka = KO().abilities || {};
      for (const id in ka) { const en = engName('abilities', id); if (en && s.includes(en)) s = s.split(en).join(ka[id]); }
    }
    return s;
  }

  // ================= learning log =================
  // A log entry = { text, undo?, event? }. undo reverts the state change so a
  // mis-logged action can be deleted cleanly; event is the structured record for export.
  function logEvent(text, undo) { battle.log.unshift({ text: `▸ ${text}`, undo }); renderLog(); }
  function renderLog() {
    const l = $('log'); l.innerHTML = '';
    if (!battle.log.length) { l.appendChild(el('div', null, t('Nothing logged yet.'))); return; }
    battle.log.forEach((entry, i) => {
      const row = el('div', 'log-row');
      row.appendChild(el('span', null, entry.text));
      const x = el('button', 'mini ghost log-del', '✕'); x.title = t('Delete');
      x.onclick = () => { if (entry.undo) entry.undo(); battle.log.splice(i, 1); renderBattle(); };
      row.appendChild(x);
      l.appendChild(row);
    });
  }
  function oppName() { return loc('species', E.Opponent.effectiveSpeciesId(oppActive())); }
  function myName() { return loc('species', myActive().speciesId); }
  function statusLabel(status) { return (STATUSES.find(([id]) => id === status) || ['', status])[1]; }
  function applyMoveStatus(move, target) {
    if (!move.status || target.status) return false;
    target.status = move.status;
    return true;
  }
  function recordEvent(text, event, undo) {
    battle.log.unshift({ text: `▸ ${text}`, undo, event });
    renderLog();
  }

  function bindLog() {
    $('logMyMoveBtn').onclick = () => {
      const name = resolveInput('moves', $('logMyMove').value); const mv = E.move(name);
      if (!mv) return alert(t('Unknown move') + ': ' + $('logMyMove').value);
      const succeeded = $('logMyMoveResult').value === 'success';
      const o = oppActive();
      const applied = succeeded && applyMoveStatus(mv, o);
      $('logMyMove').value = '';
      const result = !succeeded ? ' ' + t('(missed/failed)') : applied ? ` → ${t(statusLabel(mv.status))}` : '';
      recordEvent(`${myName()}: ${loc('moves', mv.name)}${result}`,
        { actor: 'me', kind: 'move', moveId: E.toID(mv.name), succeeded },
        applied ? () => { o.status = null; } : null);
      renderOppState(); recompute();
    };
    $('logMoveBtn').onclick = () => {
      const name = resolveInput('moves', $('logMove').value); const mv = E.move(name);
      if (!mv) return alert(t('Unknown move') + ': ' + $('logMove').value);
      const succeeded = $('logOppMoveResult').value === 'success';
      const o = oppActive(); const me = myActive(); const id = E.toID(mv.name);
      const added = !o.knownMoves.includes(id);
      E.Opponent.addMove(o, mv.name); $('logMove').value = '';
      const applied = succeeded && applyMoveStatus(mv, me);
      const result = !succeeded ? ' ' + t('(missed/failed)') : applied ? ` → ${t(statusLabel(mv.status))}` : '';
      recordEvent(`${oppName()}: ${loc('moves', mv.name)}${result}`,
        { actor: 'opponent', kind: 'move', moveId: id, succeeded },
        () => { if (added) { const j = o.knownMoves.indexOf(id); if (j >= 0) o.knownMoves.splice(j, 1); } if (applied) me.status = null; });
      renderMyState(); renderOppState(); recompute();
    };
    $('logAbilityBtn').onclick = () => {
      const name = resolveInput('abilities', $('logAbility').value); const ab = E.ability(name);
      if (!ab) return alert(t('Unknown ability') + ': ' + $('logAbility').value);
      const o = oppActive(); const prev = o.revealed.ability;
      E.Opponent.revealAbility(o, ab.name); $('logAbility').value = '';
      logEvent(`${oppName()}: ${loc('abilities', ab.name)}`, () => { o.revealed.ability = prev; }); renderOppState(); recompute();
    };
    $('logItemBtn').onclick = () => {
      const name = resolveInput('items', $('logItem').value); const it = E.item(name);
      if (!it) return alert(t('Unknown item') + ': ' + $('logItem').value);
      const o = oppActive(); const prev = o.revealed.item;
      E.Opponent.revealItem(o, it.name); $('logItem').value = '';
      logEvent(`${oppName()}: ${loc('items', it.name)}`, () => { o.revealed.item = prev; }); renderOppState(); recompute();
    };
    $('logNoItem').onclick = () => {
      const o = oppActive(); const prev = o.revealed.item;
      E.Opponent.revealItem(o, null);
      logEvent(`${oppName()}: ${t('None')}`, () => { o.revealed.item = prev; }); renderOppState(); recompute();
    };
    $('saveFightBtn').onclick = saveFight;
    $('fldWeather').onchange = recompute;
    $('fldTerrain').onchange = recompute;
  }

  // Export the current battle (opponents' revealed sets + the action log) to a
  // JSON file, and append it to localStorage history for later analysis.
  function saveFight() {
    if (!battle) return;
    const rec = {
      date: new Date().toISOString(),
      format: battle.format,
      myTeam: battle.myMons.map((m) => m.raw.species),
      opponents: battle.oppMons.map((o) => ({
        species: o.species,
        ability: o.revealed.ability ? E.ability(o.revealed.ability)?.name : null,
        item: o.revealed.item ? (o.revealed.item === 'none' ? 'None' : E.item(o.revealed.item)?.name) : null,
        mega: !!o.megaEvolved,
        moves: o.knownMoves.map((id) => E.move(id)?.name || id),
      })),
      events: battle.log.filter((e) => e.event).map((e) => e.event).reverse(), // chronological
      log: battle.log.map((e) => e.text).reverse(),
    };
    try {
      const h = JSON.parse(localStorage.getItem('pochamps_history') || '[]');
      h.push(rec); localStorage.setItem('pochamps_history', JSON.stringify(h));
    } catch { /* history is best-effort */ }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(rec, null, 2)], { type: 'application/json' }));
    a.download = `pochamps-fight-${rec.date.slice(0, 19).replace(/[:T]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ================= nav =================
  function showView(which) {
    $('setupView').classList.toggle('active', which === 'setup');
    $('battleView').classList.toggle('active', which === 'battle');
    $('navSetup').classList.toggle('primary', which === 'setup');
    $('navBattle').classList.toggle('primary', which === 'battle');
  }

  // Re-render everything for the current language.
  function setLanguage(lang) {
    LANG.cur = lang; localStorage.setItem('pochamps_lang', lang);
    for (const k in _koRev) delete _koRev[k];
    applyStaticI18n();
    initData();
    renderMyTeam();
    renderOppTeam();
    if (battle) renderBattle();
  }

  // ================= init =================
  function init() {
    applyStaticI18n();
    initData();
    renderMyTeam();
    renderOppTeam();
    bindLog();
    $('langSel').value = LANG.cur;
    $('langSel').onchange = () => setLanguage($('langSel').value);
    $('navSetup').onclick = () => showView('setup');
    $('navBattle').onclick = () => { if (battle) { showView('battle'); renderBattle(); } else startBattle(); };
    $('startBtn').onclick = startBattle;
    $('saveBtn').onclick = () => { store.save(setup); flash(t('Saved.')); };
    // Picker modal events
    $('pickerClose').onclick = closePicker;
    $('pickerSearch').addEventListener('input', renderPickerGrid);
    $('pickerModal').addEventListener('click', (e) => { if (e.target === $('pickerModal')) closePicker(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePicker(); });
    showView('setup');
  }
  function flash(msg) { const b = $('saveBtn'); const orig = b.textContent; b.textContent = msg; setTimeout(() => (b.textContent = orig), 1200); }

  // Module scripts are deferred, so the DOM may already be parsed.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
