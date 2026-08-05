"""PokeHelp battle engine — Python port of src/engine/*.js.

Same logic (stats, type chart, Gen-9 damage calc, opponent uncertainty model,
recommendation engine), reading the same bundled data in ../src/data/*.json.
Stdlib only. Import `Engine` and `Opponent`, or run this file for a self-check.
"""
from __future__ import annotations
import json
import math
import re
from pathlib import Path

_DATA = Path(__file__).resolve().parent.parent / "src" / "data"
GAME_DATA = json.loads((_DATA / "gamedata.json").read_text(encoding="utf-8"))
GAME_SETS = json.loads((_DATA / "sets.json").read_text(encoding="utf-8"))

POKEDEX = GAME_DATA["pokedex"]
MOVES = GAME_DATA["moves"]
ABILITIES = GAME_DATA["abilities"]
ITEMS = GAME_DATA["items"]
TYPECHART = GAME_DATA["typechart"]
TYPES = GAME_DATA["types"]

STAT_KEYS = ["hp", "atk", "def", "spa", "spd", "spe"]

# ---------------------------------------------------------------- identifiers
def to_id(s) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(s or "").lower())

def species(name):  return POKEDEX.get(to_id(name))
def move(name):     return MOVES.get(to_id(name))
def ability(name):  return ABILITIES.get(to_id(name))
def item(name):     return ITEMS.get(to_id(name))

# ---------------------------------------------------------------- stats
NATURES = {
    "Hardy": (None, None), "Lonely": ("atk", "def"), "Brave": ("atk", "spe"), "Adamant": ("atk", "spa"), "Naughty": ("atk", "spd"),
    "Bold": ("def", "atk"), "Docile": (None, None), "Relaxed": ("def", "spe"), "Impish": ("def", "spa"), "Lax": ("def", "spd"),
    "Timid": ("spe", "atk"), "Hasty": ("spe", "def"), "Serious": (None, None), "Jolly": ("spe", "spa"), "Naive": ("spe", "spd"),
    "Modest": ("spa", "atk"), "Mild": ("spa", "def"), "Quiet": ("spa", "spe"), "Bashful": (None, None), "Rash": ("spa", "spd"),
    "Calm": ("spd", "atk"), "Gentle": ("spd", "def"), "Sassy": ("spd", "spe"), "Careful": ("spd", "spa"), "Quirky": (None, None),
}
CHAMPIONS_NATURES = [n for n in NATURES if n == "Serious" or NATURES[n][0] is not None]

def nature_mod(nature, stat):
    up, down = NATURES.get(nature, (None, None))
    if up == stat: return 1.1
    if down == stat: return 0.9
    return 1.0

def calc_stat(stat, base, iv, ev, level, nature):
    iv = 31 if iv is None else iv
    ev = 0 if ev is None else ev
    if stat == "hp":
        if base == 1: return 1  # Shedinja
        return math.floor((2 * base + iv + math.floor(ev / 4)) * level / 100) + level + 10
    val = math.floor((2 * base + iv + math.floor(ev / 4)) * level / 100) + 5
    return math.floor(val * nature_mod(nature, stat))

def compute_stats_from(dex, s):
    if not dex: return None
    level = s.get("level") or 50
    evs = s.get("evs") or {}
    ivs = s.get("ivs") or {}
    return {k: calc_stat(k, dex["baseStats"][k], ivs.get(k), evs.get(k), level, s.get("nature") or "Serious")
            for k in STAT_KEYS}

def compute_stats(s):
    dex = species(s["species"])
    return compute_stats_from(dex, s) if dex else None

def stage_mult(stage):
    stage = max(-6, min(6, int(stage)))
    return (2 + stage) / 2 if stage >= 0 else 2 / (2 - stage)

# ---------------------------------------------------------------- champions item pool
_CHAMPIONS_ITEM_IDS = {"whiteherb", "choicescarf", "focussash", "focusband", "leftovers", "brightpowder",
    "quickclaw", "kingsrock", "lifeorb", "muscleband", "wiseglasses", "expertbelt", "metronome", "bigroot",
    "lightclay", "heatrock", "icyrock", "smoothrock", "damprock", "widelens", "zoomlens", "ironball",
    "shedshell", "silkscarf", "miracleseed", "charcoal", "mysticwater", "magnet", "silverpowder", "sharpbeak",
    "hardstone", "poisonbarb", "softsand", "nevermeltice", "blackbelt", "twistedspoon", "spelltag",
    "dragonfang", "blackglasses", "metalcoat", "fairyfeather", "mentalherb", "shellbell", "scopelens", "lightball"}
_champ_items = None
def _champions_item_set():
    global _champ_items
    if _champ_items is None:
        _champ_items = set(_CHAMPIONS_ITEM_IDS)
        for iid, it in ITEMS.items():
            if it.get("isBerry") or it.get("megaStone"):
                _champ_items.add(iid)
    return _champ_items
def is_champions_item(iid): return to_id(iid) in _champions_item_set()

# ---------------------------------------------------------------- mega evolution
_mega_map = None
def _build_mega_map():
    global _mega_map
    _mega_map = {}
    for iid, it in ITEMS.items():
        ms = it.get("megaStone")
        if not ms: continue
        for base, forme in ms.items():
            fid = to_id(forme)
            fdex = POKEDEX.get(fid)
            if not fdex: continue
            if not re.match(r"^Mega(-[XY])?$", fdex.get("forme") or ""): continue
            if fdex.get("isNonstandard") and fdex["isNonstandard"] != "Past": continue
            _mega_map.setdefault(to_id(base), []).append({"stoneId": iid, "formeId": fid})

def mega_stones_for(species_id):
    if _mega_map is None: _build_mega_map()
    return _mega_map.get(to_id(species_id), [])
def can_mega(species_id): return len(mega_stones_for(species_id)) > 0
def mega_forme_for(species_id, item_id):
    it = ITEMS.get(to_id(item_id))
    if not it or not it.get("megaStone"): return None
    for base, forme in it["megaStone"].items():
        if to_id(base) == to_id(species_id):
            fid = to_id(forme)
            if POKEDEX.get(fid): return fid
    return None

# ---------------------------------------------------------------- type chart
def type_mult(atk_type, def_type):
    chart = TYPECHART.get(atk_type)
    if not chart: return 1
    m = chart.get(def_type)
    return 1 if m is None else m

def effectiveness(atk_type, def_types):
    mult = 1
    for t in def_types:
        mult *= type_mult(atk_type, t)
    return mult

# ---------------------------------------------------------------- damage calc
def poke_round(x):
    return math.ceil(x) if (x - math.floor(x) > 0.5) else math.floor(x)

def resolve(s):
    dex = species(s["species"])
    if not dex: return None
    base_name = dex["name"]
    species_id = to_id(s["species"])
    ability_id = to_id(s.get("ability"))
    item_id = to_id(s.get("item"))
    is_mega = False
    if s.get("mega"):
        mid = mega_forme_for(species_id, item_id)
        mdex = species(mid) if mid else None
        if mdex:
            dex, species_id, is_mega = mdex, mid, True
            ability_id = to_id(mdex["abilities"][0])
            item_id = ""
    stats = compute_stats_from(dex, s)
    max_hp = stats["hp"]
    boosts = {"atk": 0, "def": 0, "spa": 0, "spd": 0, "spe": 0}
    boosts.update(s.get("boosts") or {})
    return {
        "species": dex["name"], "baseSpecies": base_name, "speciesId": species_id, "isMega": is_mega,
        "level": s.get("level") or 50,
        "types": [s["teraType"]] if s.get("teraType") else list(dex["types"]),
        "origTypes": list(dex["types"]), "teraType": s.get("teraType"),
        "stats": stats, "maxHP": max_hp, "curHP": max_hp if s.get("curHP") is None else s["curHP"],
        "boosts": boosts, "status": s.get("status"), "abilityId": ability_id, "itemId": item_id, "raw": s,
    }

_TYPE_ITEMS = {
    "charcoal": ("Fire", 1.2), "mysticwater": ("Water", 1.2), "magnet": ("Electric", 1.2), "miracleseed": ("Grass", 1.2),
    "nevermeltice": ("Ice", 1.2), "blackbelt": ("Fighting", 1.2), "poisonbarb": ("Poison", 1.2), "softsand": ("Ground", 1.2),
    "sharpbeak": ("Flying", 1.2), "twistedspoon": ("Psychic", 1.2), "silverpowder": ("Bug", 1.2), "hardstone": ("Rock", 1.2),
    "spelltag": ("Ghost", 1.2), "dragonfang": ("Dragon", 1.2), "blackglasses": ("Dark", 1.2), "metalcoat": ("Steel", 1.2),
    "fairyfeather": ("Fairy", 1.2), "silkscarf": ("Normal", 1.2),
}
_TYPE_ABILITIES = {
    "transistor": ("Electric", 1.5), "dragonsmaw": ("Dragon", 1.5), "rockypayload": ("Rock", 1.5),
    "steelworker": ("Steel", 1.5), "steelyspirit": ("Steel", 1.5), "waterbubble": ("Water", 2),
}
_WEATHER = {"rain": "rain", "sun": "sun", "sunny": "sun", "sand": "sand", "sandstorm": "sand", "snow": "snow", "hail": "hail"}
_IMMUNITIES = {"levitate": "Ground", "voltabsorb": "Electric", "lightningrod": "Electric", "motordrive": "Electric",
    "waterabsorb": "Water", "stormdrain": "Water", "dryskin": "Water", "sapsipper": "Grass",
    "flashfire": "Fire", "wellbakedbody": "Fire", "eareater": "Ground"}

def _flags(mv): return mv.get("flags") or {}

def _def_effectiveness(move_type, defender, mv):
    ab = defender["abilityId"]
    if _IMMUNITIES.get(ab) == move_type and not _flags(mv).get("ignoreImmunity"):
        a = ability(ab)
        return 0, (a["name"] if a else ab)
    return effectiveness(move_type, defender["types"]), None

def _offensive_stat(atk, mv, crit):
    key = "atk" if mv["category"] == "Physical" else "spa"
    if mv.get("overrideOffensiveStat"): key = mv["overrideOffensiveStat"]
    stage = atk["boosts"].get(key, 0)
    if crit and stage < 0: stage = 0
    value = atk["stats"][key] * stage_mult(stage)
    if key == "atk":
        if atk["abilityId"] in ("hugepower", "purepower"): value *= 2
        if atk["abilityId"] == "hustle": value *= 1.5
        if atk["abilityId"] == "guts" and atk["status"]: value *= 1.5
        if atk["itemId"] == "choiceband": value *= 1.5
    elif key == "spa":
        if atk["abilityId"] == "solarpower": value *= 1.5
        if atk["itemId"] == "choicespecs": value *= 1.5
    return math.floor(value)

def _defensive_stat(defender, mv, crit, field):
    key = "def" if mv["category"] == "Physical" else "spd"
    if mv.get("overrideDefensiveStat"): key = mv["overrideDefensiveStat"]
    stage = defender["boosts"].get(key, 0)
    if crit and stage > 0: stage = 0
    value = defender["stats"][key] * stage_mult(stage)
    w = _WEATHER.get(to_id((field or {}).get("weather", "")))
    if key == "spd" and w == "sand" and "Rock" in defender["types"]: value *= 1.5
    if key == "spd" and defender["itemId"] == "assaultvest": value *= 1.5
    if defender["itemId"] == "eviolite": value *= 1.5
    if key == "def" and defender["abilityId"] == "furcoat": value *= 2
    if key == "def" and defender["abilityId"] == "marvelscale" and defender["status"]: value *= 1.5
    return math.floor(value)

def _ko_chance(damages, hp):
    lo, hi = damages[0], damages[-1]
    ohko = sum(1 for d in damages if d >= hp) / len(damages)
    guaranteed = math.ceil(hp / lo)
    best = math.ceil(hp / hi)
    if ohko >= 1: label = "Guaranteed OHKO"
    elif ohko > 0: label = f"{round(ohko * 100)}% OHKO"
    elif guaranteed == best: label = f"Guaranteed {guaranteed}HKO"
    else: label = f"{best}-{guaranteed}HKO"
    return {"ohko": ohko, "guaranteedHits": guaranteed, "bestHits": best, "label": label}

def calc(atk, defender, mv, field=None, opts=None):
    field = field or {}
    opts = opts or {}
    if isinstance(mv, str): mv = move(mv)
    if not mv: return {"error": "unknown move"}
    category = mv["category"]
    if category == "Status":
        return {"move": mv["name"], "category": category, "damage": [0, 0], "pct": [0, 0], "effectiveness": None, "isStatus": True}

    move_type = mv["type"]
    type_eff, immune_reason = _def_effectiveness(move_type, defender, mv)
    if type_eff == 0:
        return {"move": mv["name"], "category": category, "damage": [0, 0], "pct": [0, 0],
                "effectiveness": 0, "immuneReason": immune_reason, "isStatus": False}

    bp = mv["basePower"] if isinstance(mv.get("basePower"), (int, float)) else 0
    if mv.get("variablePower") and not bp: bp = 60
    bp = max(1, bp)
    fl = _flags(mv)
    contact, sound, punch = fl.get("contact"), fl.get("sound"), fl.get("punch")
    bite, pulse = fl.get("bite"), fl.get("pulse")
    ab = atk["abilityId"]
    if ab == "technician" and bp <= 60: bp = math.floor(bp * 1.5)
    if ab == "ironfist" and punch: bp = math.floor(bp * 1.2)
    if ab == "strongjaw" and bite: bp = math.floor(bp * 1.5)
    if ab == "megalauncher" and pulse: bp = math.floor(bp * 1.5)
    if ab == "punkrock" and sound: bp = math.floor(bp * 1.3)

    crit = bool(opts.get("crit"))
    A = _offensive_stat(atk, mv, crit)
    D = _defensive_stat(defender, mv, crit, field)
    base = math.floor(math.floor(math.floor((2 * atk["level"]) / 5 + 2) * bp * A / D) / 50) + 2

    w = _WEATHER.get(to_id(field.get("weather", "")))
    weather_mod = 1
    if w == "rain": weather_mod = 1.5 if move_type == "Water" else 0.5 if move_type == "Fire" else 1
    elif w == "sun": weather_mod = 1.5 if move_type == "Fire" else 0.5 if move_type == "Water" else 1
    if weather_mod != 1: base = poke_round(base * weather_mod)
    if crit: base = math.floor(base * 1.5)

    stab = 1
    match_tera = atk["teraType"] and move_type == atk["teraType"]
    match_orig = move_type in atk["origTypes"]
    if match_tera or match_orig:
        stab = 2 if (match_tera and match_orig) else 1.5
        if ab == "adaptability": stab = 2.25 if stab == 2 else 2

    other = 1.0
    if not crit:
        if category == "Physical" and (field.get("reflect") or field.get("auroraveil")): other *= 0.5
        if category == "Special" and (field.get("lightscreen") or field.get("auroraveil")): other *= 0.5
    it_t = _TYPE_ITEMS.get(atk["itemId"])
    if it_t and it_t[0] == move_type: other *= it_t[1]
    if atk["itemId"] == "lifeorb": other *= 1.3
    if atk["itemId"] == "expertbelt" and type_eff > 1: other *= 1.2
    if atk["itemId"] == "muscleband" and category == "Physical": other *= 1.1
    if atk["itemId"] == "wiseglasses" and category == "Special": other *= 1.1
    ab_t = _TYPE_ABILITIES.get(ab)
    if ab_t and ab_t[0] == move_type: other *= ab_t[1]
    if ab == "toughclaws" and contact: other *= 1.3
    if ab == "sheerforce" and (mv.get("secondary") or (mv.get("secondaries"))): other *= 1.3
    if ab == "neuroforce" and type_eff > 1: other *= 1.25
    if ab == "tintedlens" and type_eff < 1: other *= 2
    if ab == "sandforce" and w == "sand" and move_type in ("Rock", "Ground", "Steel"): other *= 1.3
    if ab == "sharpness" and fl.get("slicing"): other *= 1.5
    if atk["curHP"] <= atk["maxHP"] / 3:
        pinch = {"overgrow": "Grass", "blaze": "Fire", "torrent": "Water", "swarm": "Bug"}.get(ab)
        if pinch and pinch == move_type: other *= 1.5
    dab = defender["abilityId"]
    if dab in ("multiscale", "shadowshield") and defender["curHP"] >= defender["maxHP"]: other *= 0.5
    if dab in ("filter", "solidrock", "prismarmor") and type_eff > 1: other *= 0.75
    if dab == "fluffy" and contact: other *= 0.5
    if dab == "punkrock" and sound: other *= 0.5
    if dab == "icescales" and category == "Special": other *= 0.5
    if dab == "thickfat" and move_type in ("Fire", "Ice"): other *= 0.5
    if dab == "heatproof" and move_type == "Fire": other *= 0.5
    if dab == "purifyingsalt" and move_type == "Ghost": other *= 0.5
    if dab == "dryskin" and move_type == "Fire": other *= 1.25
    if dab == "fluffy" and move_type == "Fire": other *= 2

    burned = atk["status"] == "brn" and category == "Physical" and ab != "guts" and to_id(mv["name"]) != "facade"

    damages = []
    for r in range(85, 101):
        d = math.floor(base * r / 100)
        d = poke_round(d * stab)
        d = math.floor(d * type_eff)
        if burned: d = math.floor(d * 0.5)
        d = poke_round(d * other)
        damages.append(max(1, d))
    lo, hi = damages[0], damages[-1]
    max_hp = defender["maxHP"]
    return {
        "move": mv["name"], "category": category, "type": move_type,
        "damage": [lo, hi], "damages": damages,
        "pct": [round(lo / max_hp * 100, 1), round(hi / max_hp * 100, 1)],
        "effectiveness": type_eff, "stab": stab, "crit": crit,
        "ko": _ko_chance(damages, defender["curHP"]), "A": A, "D": D, "bp": bp,
    }

# ---------------------------------------------------------------- opponent model
_ARCHETYPES = [
    ("offense", "Fast offensive", 1.0),
    ("physdef", "Physically bulky", 0.8),
    ("specdef", "Specially bulky", 0.8),
    ("balanced", "Balanced bulk", 0.9),
]
def _archetype_spread(arch_id, dex):
    phys = dex["baseStats"]["atk"] >= dex["baseStats"]["spa"]
    if arch_id == "offense":
        return ("Jolly", {"atk": 252, "spe": 252, "hp": 4}) if phys else ("Timid", {"spa": 252, "spe": 252, "hp": 4})
    if arch_id == "physdef": return ("Impish", {"hp": 252, "def": 252, "spd": 4})
    if arch_id == "specdef": return ("Careful", {"hp": 252, "spd": 252, "def": 4})
    return ("Serious", {"hp": 252, "def": 128, "spd": 128})

COMMON_ITEMS = [
    {"id": "leftovers"}, {"id": "lifeorb"}, {"id": "choicescarf"},
    {"id": "focussash"}, {"id": "sitrusberry"}, {"id": "mentalherb"},
]

def sets_profile(species_id): return GAME_SETS.get(to_id(species_id))
def _is_legal_move(mid):
    mv = move(mid)
    return bool(mv) and not mv.get("isNonstandard")

class Opponent:
    def __init__(self, sp, level=50):
        dex = species(sp)
        if not dex: raise ValueError("Unknown species: " + str(sp))
        self.species = dex["name"]
        self.speciesId = to_id(sp)
        self.dex = dex
        self.level = level
        self.revealed = {"ability": None, "item": None, "nature": None, "teraType": None}
        self.revealedEVs = None
        self.knownMoves = []
        self.ruledOutAbilities = []
        self.speedBounds = {"min": None, "max": None}
        self.fainted = False
        self.curHPpct = 100
        self.boosts = {"atk": 0, "def": 0, "spa": 0, "spd": 0, "spe": 0}
        self.status = None
        self.megaEvolved = False
        self.megaFormeId = None

    # observations
    def reveal_ability(self, a): self.revealed["ability"] = to_id(a)
    def reveal_item(self, i): self.revealed["item"] = to_id(i) if i else "none"
    def reveal_tera(self, t): self.revealed["teraType"] = t
    def add_move(self, m):
        mid = to_id(m)
        if mid and mid not in self.knownMoves: self.knownMoves.append(mid)
    def mega_evolve(self, forme_id=None):
        stones = mega_stones_for(self.speciesId)
        if not stones: return False
        self.megaFormeId = to_id(forme_id) if forme_id else stones[0]["formeId"]
        self.megaEvolved = True
        mdex = species(self.megaFormeId)
        if mdex: self.revealed["ability"] = to_id(mdex["abilities"][0])
        return True

    def effective_species_id(self):
        return self.megaFormeId if (self.megaEvolved and self.megaFormeId) else self.speciesId
    def effective_dex(self): return species(self.effective_species_id()) or self.dex

    def possible_abilities(self):
        if self.megaEvolved: return [to_id(self.effective_dex()["abilities"][0])]
        if self.revealed["ability"]: return [self.revealed["ability"]]
        return [a for a in map(to_id, self.dex["abilities"]) if a not in self.ruledOutAbilities]

    def likely_moves(self, n=6):
        prof = sets_profile(self.speciesId)
        if not prof: return []
        known = set(self.knownMoves)
        out = []
        for mid, w in prof["moves"]:
            if mid not in known and _is_legal_move(mid):
                out.append({"id": mid, "name": move(mid)["name"], "weight": w})
            if len(out) >= n: break
        return out

    def _predicted_spreads(self, e_dex, role):
        prof = sets_profile(self.speciesId)
        if self.revealed["nature"] and self.revealedEVs:
            return [(self.revealed["nature"], self.revealedEVs, 1)]
        if prof and prof.get("spreads"):
            return [(s["nature"], s["evs"], 1 - i * 0.15) for i, s in enumerate(prof["spreads"])]
        arches = [a for a in _ARCHETYPES if (a[0] == "offense" if role == "offense" else a[0] != "offense")]
        res = []
        for aid, _label, w in arches:
            nat, evs = _archetype_spread(aid, e_dex)
            res.append((nat, evs, w))
        return res

    def _predicted_abilities(self):
        if self.megaEvolved or self.revealed["ability"]: return self.possible_abilities()
        prof = sets_profile(self.speciesId)
        legal = self.possible_abilities()
        if prof and prof.get("abilities"):
            from_prof = [a for a, _w in prof["abilities"] if a in legal]
            if from_prof: return from_prof
        return legal

    def _predicted_items(self):
        if self.megaEvolved: return [{"id": ""}]
        if self.revealed["item"]:
            return [{"id": "" if self.revealed["item"] == "none" else self.revealed["item"]}]
        prof = sets_profile(self.speciesId)
        if prof and prof.get("items"):
            legal = [iid for iid, _w in prof["items"] if is_champions_item(iid)]
            if legal: return [{"id": iid} for iid in legal[:4]]
        return list(COMMON_ITEMS)

    def _base_set(self, nature, evs, ab, it):
        return {"species": self.effective_species_id(), "level": self.level, "nature": nature, "evs": evs,
                "ability": ab, "item": it or "", "teraType": self.revealed["teraType"],
                "moves": list(self.knownMoves), "boosts": dict(self.boosts), "status": self.status, "curHP": None}

    def _apply_hp(self, c):
        if self.curHPpct is not None and self.curHPpct < 100:
            c["curHP"] = max(1, round(c["maxHP"] * self.curHPpct / 100))
        return c

    def candidates(self, role):
        if self.revealedEVs and self.revealed["nature"]:
            ab = (self.possible_abilities() or [to_id(self.effective_dex()["abilities"][0])])[0]
            s = self._base_set(self.revealed["nature"], self.revealedEVs, ab, self.revealed["item"])
            return [{"combatant": self._apply_hp(resolve(s)), "weight": 1, "abilityId": ab, "itemId": s["item"]}]
        e_dex = self.effective_dex()
        out = []
        for nature, evs, weight in self._predicted_spreads(e_dex, role):
            for ab in self._predicted_abilities():
                for it in self._predicted_items():
                    s = self._base_set(nature, evs, ab, it["id"])
                    out.append({"combatant": self._apply_hp(resolve(s)), "weight": weight or 0.6,
                                "abilityId": ab, "itemId": it["id"]})
        return out

# ---------------------------------------------------------------- recommendation
def _round1(x): return math.floor(x * 10 + 0.5) / 10

def eff_speed(c, field=None):
    spe = c["stats"]["spe"] * stage_mult(c["boosts"].get("spe", 0))
    if c["status"] == "par" and c["abilityId"] != "quickfeet": spe *= 0.5
    if c["itemId"] == "choicescarf": spe *= 1.5
    if field and field.get("myTailwind"): spe *= 2
    return math.floor(spe)

def opp_speed_range(opp, field=None):
    sid = opp.effective_species_id()
    fast = compute_stats({"species": sid, "level": opp.level, "nature": "Timid", "evs": {"spe": 252}})["spe"]
    can_scarf = not opp.megaEvolved and (not opp.revealed["item"] or opp.revealed["item"] == "choicescarf")
    if can_scarf: fast = math.floor(fast * 1.5)
    if field and field.get("oppTailwind"): fast *= 2
    slow = compute_stats({"species": sid, "level": opp.level, "nature": "Serious", "evs": {}})["spe"]
    lo, hi = slow, fast
    if opp.speedBounds["min"] is not None: lo = max(lo, opp.speedBounds["min"])
    if opp.speedBounds["max"] is not None: hi = min(hi, opp.speedBounds["max"])
    return {"min": lo, "max": hi}

def speed_verdict(my_speed, rng):
    if my_speed > rng["max"]: return {"order": "faster", "text": "You outspeed"}
    if my_speed < rng["min"]: return {"order": "slower", "text": "You are outsped"}
    return {"order": "unknown", "text": "Speed depends on their spread/item"}

def _eval_move(my_active, opp, mv, field):
    cands = opp.candidates("defense")
    wsum = min_pct = 0.0
    min_pct, max_pct, ko_weighted, immune = math.inf, -math.inf, 0.0, 0.0
    warnings, immune_abilities = set(), set()
    for cd in cands:
        wsum += cd["weight"]
        r = calc(my_active, cd["combatant"], mv, field, {})
        if r.get("isStatus"): continue
        if r["effectiveness"] == 0:
            immune += cd["weight"]
            if r.get("immuneReason"): immune_abilities.add(r["immuneReason"])
            continue
        min_pct = min(min_pct, r["pct"][0]); max_pct = max(max_pct, r["pct"][1])
        ko_weighted += cd["weight"] * r["ko"]["ohko"]
        if cd["abilityId"] == "multiscale" and r["effectiveness"] > 0: warnings.add("Multiscale halves this at full HP")
    immune_chance = immune / wsum
    if 0 < immune_chance < 0.99:
        for a in immune_abilities: warnings.add("Blocked if it has " + a)
    can_sash = not opp.revealed["item"] or opp.revealed["item"] == "focussash"
    if can_sash and opp.curHPpct >= 100 and ko_weighted / wsum > 0.5:
        warnings.add("Focus Sash could let it survive with 1 HP")
    mo = move(mv) if isinstance(mv, str) else mv
    return {"type": "move", "name": mo["name"], "moveId": to_id(mo["name"]), "category": mo["category"],
            "priority": mo.get("priority", 0), "isStatus": mo["category"] == "Status",
            "dmgPct": [0, 0] if min_pct is math.inf else [min_pct, max_pct],
            "koChance": ko_weighted / wsum, "immuneChance": immune_chance, "warnings": list(warnings)}

def _proxy_move(t, dex):
    physical = dex["baseStats"]["atk"] >= dex["baseStats"]["spa"]
    return {"name": t + " STAB (est.)", "type": t, "category": "Physical" if physical else "Special",
            "basePower": 90, "priority": 0, "flags": {}}
def _opp_field(field):
    f = dict(field or {})
    f.update({"reflect": (field or {}).get("myReflect"), "lightscreen": (field or {}).get("myLightScreen"),
              "auroraveil": (field or {}).get("myAuroraVeil")})
    return f

def incoming_threat(my_active, opp, field):
    cands = opp.candidates("offense")
    worst = {"pct": [0, 0], "koChance": 0, "name": None}
    test = [move(m) for m in opp.knownMoves if move(m) and move(m)["category"] != "Status"]
    proxy = False
    if not test:
        predicted = [move(p["id"]) for p in opp.likely_moves(8)]
        predicted = [mv for mv in predicted if mv and mv["category"] != "Status"
                     and (mv["basePower"] if isinstance(mv.get("basePower"), (int, float)) else 0) > 0]
        if predicted:
            test, proxy = predicted, True
        else:
            proxy = True
            e_dex = opp.effective_dex()
            test = [_proxy_move(t, e_dex) for t in e_dex["types"]]
    for cd in cands:
        for mv in test:
            r = calc(cd["combatant"], my_active, mv, _opp_field(field), {})
            if r.get("isStatus") or r["effectiveness"] == 0: continue
            if r["pct"][1] > worst["pct"][1]:
                worst = {"pct": r["pct"], "koChance": r["ko"]["ohko"], "name": mv["name"]}
    worst["proxy"] = proxy
    return worst

def _first_strike(priority, sv):
    if priority > 0: return 1
    if sv["order"] == "faster": return 1
    if sv["order"] == "unknown": return 0.5
    return 0

def _build_move_reason(em, sv, ko, threat):
    if em["immuneChance"] >= 0.99: return "No effect on this target."
    parts = [f'{em["dmgPct"][0]}-{em["dmgPct"][1]}%' +
             (", guaranteed KO" if ko > 0.99 else f", ~{round(ko*100)}% KO" if ko > 0.5 else "")]
    parts.append("moves first (priority)" if em["priority"] > 0 else sv["text"].lower())
    if threat["koChance"] > 0.5 and sv["order"] == "slower": parts.append("they may KO you first")
    return " · ".join(parts)

def _score_damage_move(em, sv, threat):
    fs = _first_strike(em["priority"], sv)
    ko = em["koChance"] * (1 - em["immuneChance"])
    dmg_frac = (em["dmgPct"][1] / 100) * (1 - em["immuneChance"])
    score = 100 * ko * (1 if fs == 1 else 0.8 if fs == 0.5 else 0.6)
    score += 45 * dmg_frac * (1 - ko)
    if threat["koChance"] > 0.5 and not (ko > 0.5 and fs > 0): score -= 30 * threat["koChance"]
    score -= 60 * em["immuneChance"]
    if em["priority"] > 0 and ko > 0.5: score += 10
    return {**em, "firstStrike": fs, "score": _round1(score), "reason": _build_move_reason(em, sv, ko, threat)}

def _status_blocked(mv, opp):
    if opp.status: return "Target already has a status condition."
    types = opp.effective_dex()["types"]
    if _flags(mv).get("powder") and "Grass" in types: return "Grass types are immune to powder moves."
    s = mv.get("status")
    if s == "brn" and "Fire" in types: return "Fire types cannot be burned."
    if s in ("psn", "tox") and ("Poison" in types or "Steel" in types): return "Poison/Steel types cannot be poisoned."
    if s == "par" and "Electric" in types: return "Electric types cannot be paralyzed."
    return None

def _mk_status(mv, score, reason, blocked=False):
    return {"type": "move", "name": mv["name"], "moveId": to_id(mv["name"]), "category": "Status",
            "isStatus": True, "priority": mv.get("priority", 0), "dmgPct": [0, 0], "koChance": 0,
            "immuneChance": 0, "warnings": [], "score": _round1(score), "reason": reason, "blocked": blocked}

def _score_status_move(mv, sv, threat, opp, my_active):
    boosts = mv.get("boosts")
    self_boost = boosts and mv.get("target") == "self" and any(v > 0 for v in boosts.values())
    if self_boost:
        cur = (my_active or {}).get("boosts", {})
        raising = [k for k in boosts if boosts[k] > 0]
        if not any(cur.get(k, 0) < 6 for k in raising):
            return _mk_status(mv, -20, "Already at max boost — cannot raise further.", True)
        already = max([cur.get(k, 0) for k in raising] + [0])
        score = 18 + (22 if threat["pct"][1] < 45 else 0) - (10 if threat["koChance"] > 0.5 else 0) - already * 14
        return _mk_status(mv, score, "Setup move — good only if you can survive the turn.")
    if mv.get("status"):
        blocked = _status_blocked(mv, opp)
        if blocked: return _mk_status(mv, -20, blocked, True)
    score = 18 - (10 if threat["koChance"] > 0.5 else 0)
    if re.search(r"Stealth Rock|Spikes|Toxic Spikes|Sticky Web", mv["name"], re.I): score += 8
    return _mk_status(mv, score, mv.get("shortDesc") or "Status move.")

def _score_switch(b, opp, field):
    incoming = incoming_threat(b, opp, field)
    best_out = best_ko = 0
    for mid in (b["raw"].get("moves") or []):
        mv = move(mid)
        if not mv or mv["category"] == "Status": continue
        em = _eval_move(b, opp, mv, field)
        best_out = max(best_out, em["dmgPct"][1]); best_ko = max(best_ko, em["koChance"])
    score = 25 * (1 - min(1, incoming["pct"][1] / 100)) + 30 * best_ko + 15 * (best_out / 100) - 12
    if incoming["koChance"] > 0.6: score -= 25
    reason = (f'Takes ~{incoming["pct"][0]}-{incoming["pct"][1]}% from {incoming["name"] or "their attack"}; '
              f'hits back for up to {round(best_out)}%{" (likely KO)" if best_ko > 0.5 else ""}.')
    return {"type": "switch", "name": b["species"], "dmgPct": [0, 0], "koChance": best_ko, "incoming": incoming,
            "warnings": ["Threat estimated (their moves unknown)"] if incoming["proxy"] else [],
            "score": _round1(score), "reason": reason}

def analyze(my_active, opp, bench=None, field=None):
    """Rank my moves + switches for the current matchup. Returns a dict with
    speed / threat / opponent summary / actions (sorted best-first)."""
    bench = bench or []
    field = field or {}
    my_speed = eff_speed(my_active, field)
    rng = opp_speed_range(opp, field)
    sv = speed_verdict(my_speed, rng)
    threat = incoming_threat(my_active, opp, field)
    actions = []
    for mid in (my_active["raw"].get("moves") or []):
        mv = move(mid)
        if not mv: continue
        if mv["category"] == "Status":
            actions.append(_score_status_move(mv, sv, threat, opp, my_active))
        else:
            actions.append(_score_damage_move(_eval_move(my_active, opp, mv, field), sv, threat))
    for b in bench:
        if not b or b["curHP"] <= 0: continue
        actions.append(_score_switch(b, opp, field))
    actions.sort(key=lambda a: a["score"], reverse=True)
    return {"speed": {"mySpeed": my_speed, "oppRange": rng, "verdict": sv},
            "threat": threat, "actions": actions, "best": actions[0] if actions else None}


# ---------------------------------------------------------------- self-check
def _demo():
    # 1) Damage parity with the JS engine: Adamant 252+ Life Orb Garchomp
    #    Earthquake vs 0/0 Garchomp == 129-152.
    atk = resolve({"species": "Garchomp", "level": 50, "nature": "Adamant",
                   "evs": {"atk": 252}, "item": "Life Orb", "ability": "Rough Skin"})
    dfn = resolve({"species": "Garchomp", "level": 50})
    r = calc(atk, dfn, "earthquake")
    assert r["damage"] == [129, 152], r["damage"]

    # 2) Type immunity: Ground vs Skarmory (Steel/Flying) == 0.
    assert effectiveness("Ground", ["Steel", "Flying"]) == 0

    # 3) Mega: Charizardite X -> Mega Charizard X (Fire/Dragon, Tough Claws).
    mega = resolve({"species": "Charizard", "item": "Charizardite X", "mega": True, "level": 50})
    assert mega["speciesId"] == "charizardmegax" and mega["types"] == ["Fire", "Dragon"]
    assert mega["abilityId"] == "toughclaws"

    # 4) Recommend: Garchomp vs Skarmory — Earthquake is a no-effect dud, not the best play.
    me = resolve({"species": "Garchomp", "level": 50, "nature": "Jolly",
                  "evs": {"atk": 252, "spe": 252}, "ability": "Rough Skin", "item": "Life Orb",
                  "moves": ["earthquake", "stoneedge", "swordsdance", "outrage"]})
    opp = Opponent("Skarmory", level=50)
    res = analyze(me, opp)
    eq = next(a for a in res["actions"] if a["name"] == "Earthquake")
    assert eq["immuneChance"] >= 0.99 and res["best"]["name"] != "Earthquake"

    # 5) Setup respects boosts: Swords Dance worthless at +6.
    me["boosts"]["atk"] = 6
    sd = next(a for a in analyze(me, opp)["actions"] if a["name"] == "Swords Dance")
    assert sd.get("blocked") and sd["score"] < 0, sd

    print("pokehelp_engine self-check OK")
    print(f'  Chomp EQ vs Chomp: {r["damage"]}  ({r["pct"][0]}-{r["pct"][1]}%)  {r["ko"]["label"]}')
    b = res["best"]
    print(f'  vs Skarmory best play: {b["name"]}  (score {b["score"]}) — {b["reason"]}')


if __name__ == "__main__":
    _demo()
