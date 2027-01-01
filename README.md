# 🗺️ WanderQuest — every road has treasure

A free, installable 3D map game that turns any real drive, cycle ride or walk
into a treasure hunt. Plan a route anywhere in the world, follow GPS
turn-by-turn directions (with a spoken guide), and collect the floating
3D crystals scattered — sparingly — along your route. Side quests offer
detours to real points of interest for relic bonuses, and every trip ends
with an epic chest.

**No accounts. No ads. No paid APIs.** The map, routing, search and terrain
all run on free, open services (see below).

## Features

- **3D globe map** — MapLibre GL with terrain, extruded buildings, sky and
  fog, in six switchable worlds (Explorer, Midnight, Blockworld, Cyberpunk,
  Treasure Map, Candy Land).
- **Three.js treasure crystals** — every reward is a spinning, bobbing
  crystal rendered in 3D on the map, coloured and sized by rarity. Epic and
  legendary crystals orbit a golden ring.
- **Three.js confetti** — particle bursts on pickups, level-ups and arrival,
  plus rarity-tuned pickup sounds and haptics.
- **Scarce, valuable rewards** — gems are deliberately spaced out
  (about 1 per 850 m on foot, 1.4 km by bike, 2.2 km by car, capped per
  trip) so each one matters. Payouts scale with rarity
  (common 35 XP → legendary 420 XP).
- **Streak bonuses** — chain pickups on a single trip to multiply payouts by
  up to ×2 (+10% per earlier pickup).
- **Epic finish chest** — arriving always pays out an epic chest, plus a
  distance-and-haul completion bonus.
- **Side quests** — optional detours to real POIs (viewpoints, historic
  sites, parks…) from OpenStreetMap, each with a relic reward.
- **Real GPS navigation** — high-accuracy fixes with smoothed heading,
  live GPS signal-quality indicator (± metres), speed, off-route detection
  with automatic rerouting, screen wake-lock, and a "next treasure" radar.
- **Voice guidance** — spoken turn-by-turn cues, hands-free voice commands
  ("next turn", "next treasure", "take me to…", "accept quest"…), on-device
  speech only.
- **Live tracking** — share a link (`/track/<id>`) so anyone can follow
  your trip on a map in real time.
- **Progression** — XP levels, coins, a vehicle garage, badges and a
  treasure collection in your Adventure Journal.
- **Demo drive** — fine days not cooperating? Preview any route in a
  simulated drive at 1×/3×/8×.
- **PWA** — installable, offline shell and tile caching via a service worker.

## How the rewards work

| Rarity    | XP  | Coins | Chance |
|-----------|-----|-------|--------|
| Common    | 35  | 10    | 68%    |
| Rare      | 80  | 22    | 23%    |
| Epic      | 170 | 48    | 7%     |
| Legendary | 420 | 130   | 2%     |

- Route gems: roughly one per 850 m (foot) / 1.4 km (bike) / 2.2 km (car),
  maximum 5–7 per trip, jittered so they don't feel metronome-regular and
  nudged away from turn instructions. Very short trips earn just the chest.
- Quest detours carry up to 2 extra gems plus the relic (always epic, 35%
  legendary) at the POI.
- Destination chest: always **epic**.
- Pickups are verified server-side (you must actually be at the crystal),
  and each subsequent pickup on the same trip adds +10% to the payout.

## Tech stack (all free tiers)

| Piece        | Provider                                  |
|--------------|-------------------------------------------|
| Map tiles    | OpenFreeMap (OpenStreetMap data)          |
| Terrain DEM  | Mapzen elevation tiles on AWS Open Data   |
| Routing      | OSRM (routing.openstreetmap.de / router.project-osrm.org) |
| Search       | Photon (photon.komoot.io)                 |
| Points of interest | Overpass API (OpenStreetMap)        |
| 3D           | Three.js (treasure crystals + confetti) via a MapLibre custom layer |
| Backend      | Next.js API routes + PostgreSQL via Drizzle ORM |

Map data © OpenStreetMap contributors. Please keep attribution intact.

## Running locally

Prerequisites: Node 20+ and a PostgreSQL database.

```bash
npm install
createdb map_game_arena_db          # one-time: create the local database
cp .env.example .env                # DATABASE_URL points at map_game_arena_db
npx drizzle-kit push                # create tables from src/db/schema.ts
npm run dev                         # http://localhost:3000  (GPS works on localhost)
```

No `DATABASE_URL` set? The app and drizzle-kit both default to
`postgresql://postgres:postgres@127.0.0.1:5432/map_game_arena_db`, so a stock
local Postgres works with zero configuration.

Production:

```bash
npm run build
npm start
```

Scripts: `npm run typecheck`, `npm run lint`, `npm run build`.

> GPS and the service worker require a secure context — HTTPS or
> `localhost` — as with any web app using the Geolocation API.

## Project structure

```
src/
  app/            Next.js pages, API routes, PWA manifest, global styles
  components/     App (game shell/HUD), MapView, Journal, SearchBox,
                  Tracker (shared live view), SparkleFX (Three.js confetti)
  lib/
    client/       useJourney (GPS + game state machine), themes (map styles),
                  threeGems (Three.js treasure layer), voice, api, fx
    server/       routing (OSRM), quests (POIs + reward placement)
    game.ts       rarity table, loot, vehicles, badges, levels
    geo.ts        haversine, route projection, formatting
  db/             Drizzle schema
public/           service worker, MapLibre worker, PWA icons
```

## Privacy

Your position is sent only to this app's own server while a trip is active
(for rerouting, collection verification and live sharing) and stored as the
trip trail. Search queries go to the Photon/OSM services above. There are no
trackers, analytics or third-party accounts.
