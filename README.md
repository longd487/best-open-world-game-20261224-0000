[![make.fun entry](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/longd487/best-open-world-game-20261224-0000/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/longd487/best-open-world-game-20261224-0000/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)

# Valley of the Shrine Bell

An open-world valley in a browser tab. Five named villages, fourteen
landmarks, roads and bridges between them, and one shrine bell that has
gone silent. Walk the roads, ask the villagers why nobody travels after
dark, clear the raider camp that taxes the carts, and ring the bell so
every village hears it.

The whole valley is generated from a seed word — the same seed grows the
same rivers, villages and camps on any machine, so a route you describe
to a friend is a route they can actually walk. Add `?seed=any-word` to
the address for a different valley.

## The world

- **128 × 128 tiles** of value-noise terrain: lakes, shores, grassland,
  pine forest, ploughed fields, mountains and snow, ringed by water.
- **5 villages** (in the default `first-bell` valley: Stonehollow,
  Emberford, Kestrel Bay, Fenwick, Willowshade), each with houses,
  fields, and four or five villagers — quest-givers, shopkeepers,
  elders and gossips, with different lines by day and by night.
- **Roads and bridges** stitch every village to the next, and spur
  roads lead to landmarks the flood-fill could not otherwise reach, so
  the entire valley can be crossed on foot. No soft-locks: generation
  proves reachability before the first frame.
- **14 landmarks**: ruins with a tipped cart, shrines under vermilion
  gates, raider camps with tents, banners and stolen crates,
  watchtowers and caves — each named, each worth gold the first time
  you explore it.
- **A four-quest chain** — Roads and Rumours, The Lost Cart, Clear the
  Camp, The Shrine Bell — with a traveller's journal (J), a fog-of-war
  minimap with village names and a gold objective marker, and
  objectives that tell you the distance and compass bearing.
- **Day and night**: a four-minute day with dawn and dusk washes, lit
  windows, fireflies, and a lantern. After dark the raiders see
  further, run faster and hit harder — fight camps by day, if you are
  wise. Lantern oil from the village shop widens your light.
- **Combat and economy**: sword swings with knockback and HP bars,
  sprinting on stamina, potions and trail bread, XP and levels, gold
  from quests, landmarks and driven-off raiders, and a shop in every
  village. Death wakes you at home with a rescue bill, not a game over.
- **Sound** is synthesised with WebAudio — sword, coins, quest
  fanfares, birdsong, crickets, and the shrine bell built from the
  inharmonic partials of cast bronze. No image, font or audio files;
  everything is painted on canvas at runtime.
- **Touch** works too: a floating joystick and ATK / E buttons.

## Play

Static files, no build step, no network: serve `game/` with any static
HTTP server (or run `node serve.ts`) and open it in desktop Chrome.

- `WASD` / arrows — walk · `Shift` — sprint (stamina)
- `Space` / `F` / click — swing your sword toward the click
- `E` — talk, shop, explore landmarks · `J` — journal
- `Q` — drink a potion · `K` — save (localStorage) · `M` — mute
- `Enter` — begin, wake up, or keep roaming after the bell

## Layout

- `game/index.html` + `game/src/*.js` — the game: seeded RNG, world
  generation, entities and night-danger raiders, the quest chain,
  canvas rendering (terrain, structures, actors, light, HUD, minimap,
  journal, shop, title), synthesised audio, and save/load. Screenshot
  scenes are staged with `?shot=village|road|shrine|camp`.
- `screenshots/` — four real renders of the game itself: the home
  village at dawn with its quest-giver, the road between villages with
  a raider camp and ruin in sight, the shrine by lantern light at
  night, and the camp fight at dusk.
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with `vendor/makefun-game.ts`.
- `serve.ts` — tiny local static server for `game/`.
- `shots.json` — the four screenshot scenes and their queries.

Built for the make.fun open-world game bounty:
https://make.fun/bounty/best-open-world-game-20261224-0000
