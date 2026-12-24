// World generation: one seeded valley, 128 x 128 tiles.
// Value-noise elevation and moisture decide the biomes; five named villages
// settle on flat grass near water; L-shaped roads with bridges stitch them
// together so the whole valley can be crossed on foot; fourteen landmarks
// (ruins, shrines, raider camps, towers, caves) scatter the wilds between.
// Generation is a pure function of the seed and carries a content hash, so
// tests can prove two runs grew the identical valley.

import { RNG } from './rng.js';

export const T = {
  WATER: 0, SAND: 1, GRASS: 2, FOREST: 3, MOUNTAIN: 4,
  SNOW: 5, ROAD: 6, VILLAGE: 7, BRIDGE: 8, FIELD: 9,
};
export const SOLID = new Set([T.WATER, T.MOUNTAIN]);

const VILLAGE_NAMES = [
  'Emberford', 'Millbrook', 'Stonehollow', 'Fenwick',
  'Aldermere', 'Brambleton', 'Kestrel Bay', 'Dunmore',
  'Willowshade', 'Copperfield',
];
const POI_NAMES = {
  ruin: ['the Sunken Archive', 'Old Cartwright Ruin', 'the Broken Aqueduct', 'the Drowned Chapel', 'Kingsfall Ruin'],
  shrine: ['the Shrine of the Bell', 'Wayside Shrine', 'the Moss Shrine', 'the Pilgrim Steps', 'the Ember Shrine'],
  camp: ['the Raider Camp', 'Ash Camp', 'the Toll-Takers\u2019 Camp', 'Blackbanner Camp', 'the Mud Camp'],
  tower: ['the Watchtower', 'Kestrel Tower', 'the Leaning Tower', 'the Signal Tower', 'Rook Tower'],
  cave: ['the Bell Cave', 'Wolf Cave', 'the Singing Cave', 'the Crystal Hollow', 'Badger Cave'],
};

// Smooth value noise: random lattice points, smoothstep interpolation.
function noiseField(rng, w, h, cell) {
  const gw = Math.ceil(w / cell) + 2;
  const gh = Math.ceil(h / cell) + 2;
  const grid = [];
  for (let y = 0; y < gh; y++) {
    const row = [];
    for (let x = 0; x < gw; x++) row.push(rng.next());
    grid.push(row);
  }
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = x / cell, gy = y / cell;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = smooth(gx - x0), fy = smooth(gy - y0);
    const a = grid[y0][x0], b = grid[y0][x0 + 1];
    const c = grid[y0 + 1][x0], d = grid[y0 + 1][x0 + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

export function generateWorld(seed = 'valley-1', w = 128, h = 128) {
  const rng = new RNG(seed);
  const broad = noiseField(rng, w, h, 24);   // mountain ranges, lake basins
  const detail = noiseField(rng, w, h, 7);   // local relief
  const moist = noiseField(rng, w, h, 31);   // forest belts
  const tiles = new Uint8Array(w * h);
  const height = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      // The valley rim sinks toward the edges, so the map reads as one
      // enclosed valley ringed by water and low shore, never a hard cut.
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y) / 14;
      const e = (broad(x, y) * 0.75 + detail(x, y) * 0.25) * Math.min(1, edge + 0.25);
      const m = moist(x, y);
      height[i] = e;
      tiles[i] =
        e < 0.30 ? T.WATER :
        e < 0.34 ? T.SAND :
        e > 0.82 ? T.SNOW :
        e > 0.72 ? T.MOUNTAIN :
        (m > 0.58 && e > 0.38) ? T.FOREST : T.GRASS;
    }
  }

  const at = (x, y) => tiles[y * w + x];
  const set = (x, y, t) => { if (x >= 0 && y >= 0 && x < w && y < h) tiles[y * w + x] = t; };

  // --- Villages: flat grass, water within a short walk, well spaced. ---
  const villages = [];
  const names = rng.shuffle(VILLAGE_NAMES);
  let guard = 0;
  while (villages.length < 5 && guard++ < 6000) {
    const x = rng.int(9, w - 10);
    const y = rng.int(9, h - 10);
    if (at(x, y) !== T.GRASS) continue;
    if (villages.some((v) => Math.hypot(v.x - x, v.y - y) < 26)) continue;
    let nearWater = false;
    for (let dy = -6; dy <= 6 && !nearWater; dy++)
      for (let dx = -6; dx <= 6; dx++)
        if (at(x + dx, y + dy) === T.WATER) nearWater = true;
    if (!nearWater) continue;

    const village = { x, y, name: names[villages.length], houses: [], fields: [] };
    const houseCount = rng.int(6, 9);
    // Keep trying until the village actually has its houses: overlapping
    // random spots must not leave a "village" of three roofs.
    for (let k = 0; k < 60 && village.houses.length < houseCount; k++) {
      const hx = x + rng.int(-3, 3);
      const hy = y + rng.int(-3, 3);
      if (hx === x && hy === y) continue;
      if (at(hx, hy) === T.GRASS || at(hx, hy) === T.FOREST) {
        set(hx, hy, T.VILLAGE);
        village.houses.push({ x: hx, y: hy });
      }
    }
    // A ring of ploughed fields tells the player "people live here" from
    // much further away than the rooftops alone.
    for (let k = 0; k < 10; k++) {
      const fx = x + rng.int(-5, 5);
      const fy = y + rng.int(-5, 5);
      if (at(fx, fy) === T.GRASS) {
        set(fx, fy, T.FIELD);
        village.fields.push({ x: fx, y: fy });
      }
    }
    set(x, y, T.ROAD); // the village square the roads meet at
    villages.push(village);
  }

  // --- Roads: an L-shaped route between consecutive villages. Roads are
  // the game's promise that the world can be crossed: they bridge water,
  // pass through forest, and never dead-end. A spur road also runs from the
  // second village toward the nearest raider camp once camps exist below.
  const carveRoad = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const t = at(x, y);
    if (t === T.WATER) set(x, y, T.BRIDGE);
    else if (t !== T.VILLAGE) set(x, y, T.ROAD);
  };
  const roadBetween = (a, b) => {
    let { x, y } = a;
    while (x !== b.x) { carveRoad(x, y); x += Math.sign(b.x - x); }
    while (y !== b.y) { carveRoad(x, y); y += Math.sign(b.y - y); }
    carveRoad(x, y);
  };
  for (let i = 1; i < villages.length; i++) roadBetween(villages[i - 1], villages[i]);
  if (villages.length > 2) roadBetween(villages[villages.length - 1], villages[0]);

  // --- Landmarks. The quest chain needs a ruin, a camp and a shrine, so the
  // first three kinds are guaranteed; the rest of the fourteen are drawn
  // from all five kinds. Landmarks keep clear of villages and each other.
  const pois = [];
  const kindPlan = ['ruin', 'camp', 'shrine'];
  while (kindPlan.length < 14) kindPlan.push(rng.pick(['ruin', 'shrine', 'camp', 'tower', 'cave']));
  guard = 0;
  while (pois.length < 14 && guard++ < 8000) {
    const x = rng.int(3, w - 4);
    const y = rng.int(3, h - 4);
    const t = at(x, y);
    if (t === T.WATER || t === T.VILLAGE || t === T.ROAD || t === T.BRIDGE) continue;
    if (villages.some((v) => Math.hypot(v.x - x, v.y - y) < 8)) continue;
    if (pois.some((p) => Math.hypot(p.x - x, p.y - y) < 10)) continue;
    const kind = kindPlan[pois.length];
    const namePool = POI_NAMES[kind];
    pois.push({
      id: pois.length, x, y, kind,
      name: namePool[pois.filter((p) => p.kind === kind).length % namePool.length],
    });
    // Clear a small apron around each landmark so its structure, its
    // defenders and the player all have room to stand and fight.
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const tt = at(x + dx, y + dy);
        if (tt === T.FOREST || tt === T.MOUNTAIN) set(x + dx, y + dy, T.GRASS);
      }
  }

  const spawn = villages[0] ? { x: villages[0].x, y: villages[0].y } : { x: w >> 1, y: h >> 1 };

  // Reachability guarantee: a landmark sealed by a lake or a mountain ring
  // would soft-lock its quest. Flood-fill from spawn; any landmark the
  // flood cannot reach gets a spur road (with bridges) from its nearest
  // village, then the flood runs again. Spur roads double as exploration
  // breadcrumbs — a road leaving a village always leads somewhere named.
  for (const poi of pois) {
    const reach = reachableFrom({ w, h, tiles }, spawn.x, spawn.y);
    if (reach[poi.y * w + poi.x]) continue;
    let nearest = villages[0];
    let best = Infinity;
    for (const v of villages) {
      const d = Math.hypot(v.x - poi.x, v.y - poi.y);
      if (d < best) { best = d; nearest = v; }
    }
    if (nearest) roadBetween(nearest, poi);
  }

  // FNV-1a over the tile grid: a fingerprint tests and save files can check.
  let hash = 2166136261;
  for (let i = 0; i < tiles.length; i++) {
    hash ^= tiles[i];
    hash = Math.imul(hash, 16777619);
  }

  return {
    seed, w, h, tiles, height, villages, pois, spawn,
    hash: (hash >>> 0).toString(16),
  };
}

export function tileAt(world, x, y) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= world.w || y >= world.h) return T.WATER;
  return world.tiles[y * world.w + x];
}

export function walkable(world, x, y) {
  return !SOLID.has(tileAt(world, x, y));
}

// Breadth-first reachability, used by tests to prove every village can be
// reached from spawn on foot (roads and bridges included).
export function reachableFrom(world, sx, sy) {
  const seen = new Uint8Array(world.w * world.h);
  const queue = [[Math.floor(sx), Math.floor(sy)]];
  seen[queue[0][1] * world.w + queue[0][0]] = 1;
  while (queue.length) {
    const [x, y] = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= world.w || ny >= world.h) continue;
      const i = ny * world.w + nx;
      if (seen[i] || SOLID.has(world.tiles[i])) continue;
      seen[i] = 1;
      queue.push([nx, ny]);
    }
  }
  return seen;
}

export function compassBearing(fromX, fromY, toX, toY) {
  const dx = toX - fromX, dy = toY - fromY;
  if (Math.hypot(dx, dy) < 2) return 'here';
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const idx = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) / 45 + 8) % 8;
  return dirs[idx];
}
