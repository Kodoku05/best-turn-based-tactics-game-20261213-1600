# best-turn-based-tactics-game-20261213-1600
[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Kodoku05/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Kodoku05/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

# 🔥 Emberfall Tactics

A complete, original **turn-based tactics game** in plain static files — no build step, no
libraries, no network requests, no external assets. Every sprite, tile, sound and particle is
drawn or synthesized in code.

Lead **6 heroes** through a **3-map campaign** (Emberford Crossing → The Ashen Hollow →
Throne of Cinders) against **5 enemy types** (Ash Brute, Skirmisher, Ashbow, Hexer and the
boss **Warchief Gorath**, 78 HP, who rallies his host). Each map is a **14×10 grid** with an
objective banner, turn counter, enemies-remaining tracker, star-rated victory screen and a
defeat/retry screen.

## Systems

- **6 classes, 6 signature abilities** (with cooldowns): Knight *Shield Wall*, Archer
  *Volley* (cross AoE, range 2–4), Mage *Fireball* (3×3 blast + burn), Cleric *Heal* (+14 HP),
  Rogue *Dash* (+3 move, backstab crits + poison), Lancer *Charge* (+3 move, +6 damage,
  knockback).
- **Initiative turn order**: units activate by speed; the top bar shows the next 11 units with
  portraits, HP and the active unit highlighted.
- **Movement & ranges**: Dijkstra move-range overlay (blue) with terrain costs, attack/threat
  overlay (red corner ticks that never hide the board), dotted path preview on hover, undo-move.
- **Combat forecast before you commit**: damage, hit %, crit %, counterattack, lethal warning
  and the reasons (forest cover, high ground, flanking, backstab, shield). Resolution shows
  floating damage, `CRIT!`, `MISS — forest cover`, status icons and a 6-entry battle log.
- **Terrain that changes the plan**: forest = cost 2 + 20% evade, hill = cost 2 + 10% hit +
  1 range, river/lava/walls impassable, walls block arrows (line of sight), road/bridge cost 1.
- **Status effects**: burn, poison, shield (+4 DEF), hexed (+2 damage taken), charging.
- **Real enemy AI**: scores every reachable tile × target with the actual combat forecast —
  secures kills, finishes the wounded, targets Clerics/Mages, stands in cover, keeps ranged
  units at range, hexes/slams/dashes, and the boss rallies when his host is bloodied. Enemy
  activations animate step by step.
- **Feel**: painted terrain (grass, pines, hills, animated river, ruined walls, cobbled road,
  plank bridge, ember-cracked stone, lava), distinct code-drawn unit silhouettes with class
  weapons/headgear, HP bars + numbers, particles, drifting embers, screen banners.
- **Audio**: fully synthesized WebAudio SFX (move, hit, miss, crit, heal, fireball, volley,
  shield, dash, death, victory/defeat jingles) over a soft ambient pad, with a visible mute
  toggle (`M`). No audio files.

## Controls

Mouse for everything, plus keyboard: **WASD/arrows** cursor, **Enter/Space** confirm/strike,
**Tab** cycle heroes, **1** ability, **E** end turn, **U/Z** undo move, **Esc** cancel,
**M** mute, right-click cancels.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Screenshot staging (deterministic, seeded): `?shot=1` mid-battle forecast, `?shot=2` Fireball
targeting, `?shot=3` boss fight, `?shot=4` victory screen. No parameter = title screen, then
the playable campaign.

## Source layout (`game/src/`, one job per file)

| File | Job |
| --- | --- |
| `config.js` | Board geometry, class/enemy stat blocks, the 3 campaign maps, seeded RNG |
| `terrain.js` | Tile definitions: move cost, evade/hit/range modifiers, line-of-sight |
| `units.js` | Unit factory, status effects and ticking, unit queries |
| `pathfinding.js` | Dijkstra move range, path reconstruction, weapon tiles, LoS, threat tiles |
| `combat.js` | Shared forecast + resolution (crit, counter, miss reasons, riders) |
| `abilities.js` | Ability table, AoE shapes, support/heal application |
| `ai.js` | Enemy planning: forecast-scored tile × target search |
| `render.js` | All canvas painting: terrain, overlays, sprites, particles, floaters |
| `ui.js` | DOM HUD: header, initiative chips, unit card, forecast, log, overlays |
| `input.js` | Mouse/keyboard → game intents |
| `audio.js` | Synthesized WebAudio SFX + ambient pad + mute |
| `main.js` | State, initiative turn flow, animation, campaign, shot staging |
