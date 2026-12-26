# Sundara Isles — The Lantern Road

[![make.fun bounty](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/sunarto29/best-open-world-20261225/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/sunarto29/best-open-world-20261225/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)

A complete, original open-world game that plays offline in a desktop browser
from its own static files, built for the make.fun bounty
[Make the best open world game](https://make.fun/bounty/best-open-world-game-20261224-0000).

**The storm put out the eight lanterns of Sundara.** You are the traveller
with the last lit lantern, and the whole island is yours to cross: five
regions (Whisperwood, Sunmeadow Vale, Ember Highlands, Mistral Coast,
Duskfen Marsh), five towns joined by dirt roads, a river with a waterfall,
a forge that smokes, a port with bobbing boats, standing stones, a ruined
gate, two lighthouses — and a horse cart you can hitch up whenever the road
gets long.

## The task

Relight all **8 lanterns** scattered to the island's far corners. The HUD
always names the nearest dark lantern and points an arrow at it; the map
(**M**) draws your dashed route across the island. Along the way: talk to
six named islanders, gather 40 shrine motes, discover 10 places, and mind
the day — night falls, stars come out, rain sweeps in, and lit lanterns
glow against the dark.

## Play

```sh
node serve.ts
# open http://localhost:8080
```

Or serve the `game/` folder with any static file server. No build step, no
network requests, no libraries: plain canvas 2D and synthesised WebAudio.

| Input | Action |
| --- | --- |
| WASD / arrows | Walk (wade shallows, faster on roads) |
| Shift | Sprint (drains stamina) / gallop the cart |
| E | Talk · light a lantern · hitch or leave the cart |
| M | Full island map with your route |
| Space | Hop |
| P | Pause |
| R | Restart the run |

## The world

- **Lanternwick** — the lantern-keepers' town at the island's heart
- **Port Mistral** — docks, boats, and Sella the fisher
- **Emberfall Forge** — Bram's smoking forge in the highlands
- **Whispergate** — a ruined gate in the pine forest
- **Duskfen Village** — reed beds and firefly shrines
- **The First Beacon, Gullspire Light, Sundara Falls, Standing Stones,
  Crossroads Market** — landmarks worth the walk

A full day lasts four minutes. Weather rolls between clear, breeze and
rain. The cart is faster than walking and faster still on roads, but it
cannot swim — bridges and fords matter.

## Layout

- `game/index.html` — the page; everything it loads lives under `game/`
- `game/src/world.js` — island shape, regions, roads, river, places,
  lanterns, islanders, seeded scatter
- `game/src/main.js` — simulation, rendering, HUD, map, dialogue, audio
- `main.ts` — hands the entry in: copies `game/` + `screenshots/`, writes the dossier
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — real renders of the game (`?shot=cover|map|cart|night`)
