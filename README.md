# PokeHelp V0.1 — Pokémon Battle Advisor

A browser tool that helps you win **Pokémon Champions** battles. Built for the game's current
rules: **Singles**, **Mega Evolution only** (the launch gimmick), and Champions' restricted
item/nature pools. You enter your team fully and the opponent's team by species only. During
the battle you log what the opponent does — moves used, ability/item revealed, Mega Evolution —
and the advisor tells you the best move (or switch) each turn, reasoning over everything the
opponent *could* still be hiding and narrowing it down as the game goes on.

Vanilla-JS + Vite. Runs entirely in the browser (installable PWA, works offline). No backend,
no accounts, no tracking — your teams are saved only in your own browser.

## Features at a glance

- 🎯 Per-turn **move/switch recommendation** with damage %, KO chance, speed read, and risk warnings
- 🕵️ **Uncertainty engine** — narrows the opponent's hidden ability/item/spread as info is revealed
- 🔮 **Move prediction** from a bundled competitive-set database (before they reveal anything)
- ⚡ **Mega Evolution** modelled for both sides (stats/typing/ability swap)
- 🖼️ **Visual Pokémon picker** — search by name (EN/KO) and filter by one or two types, with sprites
- 🇬🇧 / 🇰🇷 **English & Korean** UI and names (matches the Korean version of the game)
- 📝 **Battle log** with per-entry undo/delete and a **fight-log export** (JSON) for later analysis
- 🧢 **Bring 3 of 6** team-preview selection per side

## Matches Pokémon Champions' systems

- **Singles** format (build up to 6, bring 3).
- **Mega Evolution** is the only battle gimmick (no Tera / Dynamax / Z-Moves — not legal in the
  current regulation). Give a Pokémon its Mega Stone as its held item, then Mega Evolve it in
  battle; the advisor recomputes with the Mega forme's stats, typing, and ability. You (and the
  opponent) can Mega Evolve once per battle.
- **Restricted item pool** — Choice Band, Choice Specs, Assault Vest, Rocky Helmet, Loaded Dice,
  Black Sludge, and Eviolite were cut in Champions, so the tool never assumes the opponent has them.
- **Natures** — the removed neutral natures (Hardy/Docile/Bashful/Quirky) are gone; Serious stays.

## Move prediction & language

- **Predicted movesets** — from a bundled competitive-sets database (Smogon, gen 7/9, singles
  formats led by Battle Stadium Singles). Before the opponent reveals anything, the tool shows
  its *likely* moves and uses them to estimate incoming threat, and it weights the opponent's
  probable items/abilities/spreads. Everything is filtered to Champions-legal items. As you log
  real moves, the known moves take over from the predictions.
- **English / 한국어** — pick your language in the top-right. All Pokémon, move, ability, item,
  and type names switch to Korean (matching what you see in the Korean version of the game), and
  you can type names in either language. Recommendation reasons are localized too.

## Picking Pokémon by picture

- Every Pokémon shows its **sprite** — in the team slots, the battle pickers, and the active panels.
- Click the **🔍 button** next to any species field to open a **visual picker**: filter by **type**,
  search by name (English or Korean), and click the picture to select. No more guessing from a name.
- Filter by **multiple types at once** (AND) — pick 드래곤 + 땅 to find Garchomp.
- Each team slot's **move autocomplete is limited to that species' learnset** (gen-9 legal), so you
  can't accidentally give a Pokémon a move it can't learn.
- Sprites load from Pokémon Showdown's sprite server. The app is a PWA: once loaded it works
  offline (app shell is precached), and sprites are cached after first view. To make sprites
  fully offline from the start, download a sprite set and point `SPRITE_BASE` in
  `src/main.js` at a local folder.

## Running it

**Windows — easiest:** double-click **`run.bat`**. It checks that Node.js is installed (offers to
install the LTS via `winget` if not), runs `npm install` on first use, then gives you a menu:

```
[1] Dev server (hot reload)   [2] Build (dist/)   [3] Preview build   [4] Rebuild data   [Q] Quit
```

Pick **1** and open the printed URL (http://localhost:5173) in your browser.

**Any platform / manual:** this is a [Vite](https://vitejs.dev) project.

```bash
npm install      # one-time
npm run dev      # local dev server with hot reload (http://localhost:5173)
npm run build    # production build into dist/
npm run preview  # serve the production build locally
```

Requirements: Node.js 18+ (20+ recommended) and npm. Nothing else — no database, no API keys;
all data is bundled. Only sprite images are fetched from the network.

## Deploying

`npm run build` produces a fully static site in `dist/` with relative asset paths, so it works
on any static host:

- **Netlify / Vercel** — build command `npm run build`, publish directory `dist`.
- **GitHub Pages** — push `dist/` (or use an action); relative `base` means no extra config for
  project sub-paths.
- **Any web server** — copy `dist/` to the web root.

## How to use

The app has two tabs at the top: **1 · Team Setup** and **2 · Battle**. Language (English / 한국어)
is in the top-right.

1. **Team Setup**
   - *Your team:* pick each Pokémon and fill in ability, item, nature, EVs, and 4 moves (use the 🔍 picker).
   - *Opponent team:* enter species only (up to 6 — they bring 3). You don't know their sets yet.
   - **Save teams** stores both teams in your browser, so they're still there next time you open
     the page. Everything is local — nothing is uploaded.
   - Click **Start Battle →**.
2. **Battle**
   - Pick who's active on each side, and set the field (weather, terrain, screens).
   - The **🎯 Recommended actions** panel ranks every move and switch with a score, damage %,
     KO chance, speed verdict, and warnings (e.g. "Blocked if it has Levitate",
     "Focus Sash could let it survive"). Read the top row, play it.
   - Keep the battle state current: set HP, stat boosts, and status for both sides.
   - **Mega Evolve** your active Pokémon (if it holds a Mega Stone) with the ⚡ button.
3. **Learning loop** — the whole point
   - Use the **📝 Log what the opponent does** panel every turn. Record the move they used (and
     whether it succeeded or missed/failed), an **ability revealed**, an **item revealed**, or
     **Mark opp: no item** when a Knock Off / Trick shows they're holding nothing. Your own move
     goes in the same panel.
   - Each entry immediately re-ranks the advice above: revealing a move or item rules out
     candidate sets, which tightens the speed and damage reads.
   - Mis-logged something? Each log row has a **✕** that undoes its effect (removes the move from
     the opponent's known set, clears an applied status, restores a previous reveal).
   - **💾 Save fight log** downloads the battle as JSON (opponents' final known sets + the action
     log) and keeps a copy in your browser's history for later analysis.
   - By late game the advisor knows almost everything about their set and its calls get very precise.

## How the advice is computed

- **Damage calculator** — the real Gen-9 formula: STAB, type effectiveness, weather, crits,
  burn, screens, Mega-forme stats/typing/ability, and the competitively important item/ability
  modifiers, producing min–max damage rolls and KO probabilities.
- **Uncertainty model** — for each opponent Pokémon it tracks the set of *possible* abilities,
  items, and spreads. Revealing a move, ability, item, or Mega Evolution filters those candidates
  (e.g. seeing a held item rules out Choice Scarf, which tightens the speed read).
- **Recommendation engine** — scores each of your options by KO chance, who moves first,
  incoming threat, and risk (immunities, Focus Sash, Multiscale), then ranks them.

## Project layout

```
index.html              Vite entry (loads src/main.js as a module)
vite.config.js          build + PWA config
src/
  main.js               all UI (imports the engine + data + CSS)
  style.css             styling
  engine/
    core.js             shared Engine object
    stats.js            natures, EV/IV stat calc, Mega lookups, Champions item list
    typechart.js        type effectiveness
    damage.js           Gen-9 damage formula (+ Mega forme handling)
    uncertainty.js      opponent model + move prediction
    recommend.js        action scoring / ranking
    index.js            barrel that assembles and exports Engine
  data/
    gamedata.json       bundled Pokédex/moves/abilities/items/typechart (generated)
    sets.json           competitive-set profiles for move prediction (generated)
    i18n_ko.json        Korean names (generated)
    learnsets.json      per-species gen-9 learnable moves (generated)
    index.js            JSON imports re-exported
data-build/             scripts that regenerate src/data/*.json from raw sources
public/favicon.svg      app icon
```

The engine has **no DOM or Vite dependencies** (just `core.js` + JSON), so it can be reused
outside this app — e.g. for a non-Pokémon version later.

### Python engine

`python/pokehelp_engine.py` is a **standalone Python port** of the same engine (stats, type
chart, Gen-9 damage calc, opponent model, recommender) that reads the same `src/data/*.json`.
Stdlib only, no dependencies. Handy for scripting, analysis, or graphing exported fight logs.

```bash
python python/pokehelp_engine.py   # runs a self-check (verifies parity with the JS engine)
```

```python
from pokehelp_engine import resolve, Opponent, analyze
me = resolve({"species": "Garchomp", "level": 50, "nature": "Jolly",
              "evs": {"atk": 252, "spe": 252}, "ability": "Rough Skin", "item": "Life Orb",
              "moves": ["earthquake", "stoneedge", "swordsdance", "outrage"]})
res = analyze(me, Opponent("Skarmory"))
print(res["best"]["name"], res["best"]["reason"])
```

## Data sources

All game data is bundled locally (generated into `src/data/*.json`). Sources:

- **[Pokémon Showdown](https://play.pokemonshowdown.com/data/)** — Pokédex, moves, abilities,
  items, type chart, learnsets, and sprites.
- **[Smogon set data](https://data.pkmn.cc/)** (via pkmn.cc) — competitive sets for move prediction.
- **[PokéAPI](https://pokeapi.co/)** — Korean names.

To refresh after a game update, re-download the raw files into `data-build/raw/`, then:

```bash
npm run data   # runs all four generators, writing src/data/*.json
```

## Notes & limits (good first upgrades)

- Move prediction uses Smogon set data (gen 7/9), which is a strong proxy but not real Pokémon
  Champions usage stats; threat numbers for unrevealed attackers are still estimates (marked "est.").
- Korean names come from PokéAPI; a few moves/items without a Korean entry fall back to English,
  and Mega/regional forme names are constructed (e.g. "메가 리자몽 X").
- Terrain effects and some niche abilities/items aren't in the damage math yet.
- **Doubles** (Champions' other format) is not built yet — Singles only for now.
- Tera / Dynamax / Z-Move code paths exist in the engine but are disabled, since only Mega
  Evolution is legal in the current regulation. They can be re-enabled if a season allows them.

## Contributing

Issues and PRs welcome. The engine (`src/engine/`) is plain ES modules with no DOM dependency —
the easiest wins are more ability/item modifiers in `damage.js` and better opponent-set priors in
`uncertainty.js`. Run `npm run dev` and edit; there's no build step needed for development.

## License & disclaimer

[MIT](LICENSE). This is an **unofficial, non-commercial fan tool**. Pokémon and Pokémon character
names are trademarks of Nintendo, Game Freak, and The Pokémon Company; this project is not
affiliated with or endorsed by them. Game data belongs to its respective sources
(Pokémon Showdown, Smogon, PokéAPI). Please don't sell or run ads on a hosted copy.
