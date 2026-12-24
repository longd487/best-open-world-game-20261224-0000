// People of the valley: the player, villagers with roles and routines, and
// the raiders who hold the camps. Movement is smooth (continuous position,
// tile collision per axis so walls slide instead of sticking). Raiders are
// the night-danger graft: after dark they see further, run faster and hit
// harder, which makes the lantern radius and the village lights matter.

import { walkable } from './worldgen.js';
import { RNG, clamp } from './rng.js';

export function makePlayer(spawn) {
  return {
    x: spawn.x + 0.5, y: spawn.y + 0.5,
    hp: 100, maxHp: 100, stamina: 100,
    gold: 20, level: 1, xp: 0,
    inv: { potion: 2, bread: 1 },
    dir: 'down', faceX: 0, faceY: 1,
    swing: 0, swingCd: 0, hurtCd: 0, walkPhase: 0, moving: false,
  };
}

export function moveEntity(world, e, dx, dy, dt, speed = 5) {
  const nx = e.x + dx * speed * dt;
  const ny = e.y + dy * speed * dt;
  // Axis-separated collision: try x, then y, so a diagonal walk along a
  // shoreline or a mountain foot slides instead of stopping dead.
  if (walkable(world, nx, e.y)) e.x = nx;
  if (walkable(world, e.x, ny)) e.y = ny;
  if (dx || dy) {
    e.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    e.faceX = dx; e.faceY = dy;
    e.walkPhase = (e.walkPhase || 0) + dt * speed * 1.9;
    e.moving = true;
  } else {
    e.moving = false;
  }
  return e;
}

const NAMES = [
  'Mira', 'Tomas', 'Old Fen', 'Sella', 'Bram', 'Ivy', 'Corin', 'Wren',
  'Haldor', 'Pip', 'Ana', 'Joss', 'Marla', 'Edric', 'Noa', 'Silas',
];
const CLOAKS = ['#4a6fa5', '#7a5ba6', '#3f8a6d', '#b07a3f', '#8a4a6d', '#5b7a3f', '#a55a4a', '#3f6d8a'];

// Dialogue is written per role and per time of day, so the same villager is
// worth talking to twice: gossip by day, warnings by night.
const LINES = {
  quest: {
    day: [
      'The road is not safe since the camp appeared. Toll-takers, they call themselves.',
      'We lost a cart near the ruins. Find its ledger and the reward is yours.',
      'Five villages, one valley, and lately nobody travels after dark.',
    ],
    night: [
      'You are out late. Keep to the lantern light, and mind the camps.',
      'Hear that? No bell tonight. The shrine has been silent for weeks.',
    ],
  },
  lore: {
    day: [
      'They say the shrine bell rings itself on storm nights. I have heard it twice.',
      'This valley was a forge country before the river moved its bed.',
      'Every village keeps one road-mender. Ours retired. The road misses her.',
      'The towers were built to watch for raiders. Now the raiders watch us.',
    ],
    night: [
      'Fireflies over the fields mean the rain is done for a while.',
      'My grandmother swore the bell keeps the valley\u2019s luck. Ring it, would you?',
    ],
  },
  shop: {
    day: [
      'Potions, bread, and honest prices. Mostly honest.',
      'Traveller\u2019s discount, because you look like trouble finds you.',
    ],
    night: [
      'Shop is open. Night prices, but the potion is the same potion.',
      'Buy a potion. The camps get bold after dark, and so should you.',
    ],
  },
  elder: {
    day: [
      'I walked every road in this valley before my knees filed a complaint.',
      'A map is just a promise. Your feet decide whether it was true.',
    ],
    night: [
      'Sit a moment. The stars do the travelling for us old ones.',
    ],
  },
};

export const SHOP_STOCK = [
  { item: 'potion', label: 'Healing potion', price: 25, blurb: 'Restores 50 HP (Q)' },
  { item: 'bread', label: 'Trail bread', price: 8, blurb: 'Restores 20 HP (Q if no potion)' },
  { item: 'lantern-oil', label: 'Lantern oil', price: 15, blurb: 'A wider lantern tonight' },
];

export function spawnNPCs(world, seed) {
  const rng = new RNG(seed + ':npc');
  const npcs = [];
  world.villages.forEach((v, vi) => {
    const roles = ['quest', 'shop', 'lore', 'elder', 'lore'];
    const count = 4 + (vi % 2);
    for (let i = 0; i < count; i++) {
      npcs.push({
        id: npcs.length,
        name: NAMES[(vi * 4 + i) % NAMES.length],
        x: v.x + rng.range(-2.4, 2.4) + 0.5,
        y: v.y + rng.range(-2.4, 2.4) + 0.5,
        home: { x: v.x, y: v.y },
        role: roles[i % roles.length],
        village: v.name,
        cloak: CLOAKS[(vi * 3 + i) % CLOAKS.length],
        tx: null, ty: null, wait: rng.range(0, 3),
        dir: 'down', walkPhase: rng.range(0, 6), moving: false,
        hostile: false,
      });
    }
  });
  // Every raider camp gets three defenders. They are the combat the quest
  // chain points at, and the reason the roads feel different at night.
  for (const camp of world.pois.filter((p) => p.kind === 'camp')) {
    for (let i = 0; i < 3; i++) {
      npcs.push({
        id: npcs.length, name: 'Raider', hostile: true,
        x: camp.x + rng.range(-2, 2) + 0.5,
        y: camp.y + rng.range(-2, 2) + 0.5,
        home: { x: camp.x, y: camp.y }, campName: camp.name,
        hp: 34, maxHp: 34, role: 'hostile', cloak: '#8a2f2f',
        tx: null, ty: null, wait: rng.range(0, 2),
        dir: 'down', walkPhase: 0, moving: false,
        attackCd: 0, flash: 0, knockX: 0, knockY: 0,
      });
    }
  }
  return npcs;
}

export function dialogueFor(npc, rng, isNight) {
  const pool = (LINES[npc.role] || LINES.lore)[isNight ? 'night' : 'day'];
  return pool[Math.floor(rng.next() * pool.length)];
}

// Night factor: 0 through the day, 1 in deep night. Time is a day fraction
// where 0 is 06:00 dawn, 0.25 is noon and 0.75 is midnight (a full day
// lasts four minutes). A cosine over the clock hour gives a smooth dusk:
// a little darkness by 18:00, raider-dark by 20:00, easing before dawn.
export function nightFactor(time) {
  const hour = ((time * 24 + 6) % 24 + 24) % 24;
  const raw = -Math.cos(((hour - 12) * Math.PI) / 12);
  return clamp((raw + 0.25) / 1.1, 0, 1);
}
export function phaseName(time) {
  const h = ((time * 24 + 6) % 24 + 24) % 24; // time 0 = 06:00 dawn
  if (h < 5) return 'Deep night';
  if (h < 7) return 'Dawn';
  if (h < 11) return 'Morning';
  if (h < 14) return 'Midday';
  if (h < 17) return 'Afternoon';
  if (h < 19.5) return 'Dusk';
  if (h < 22) return 'Evening';
  return 'Night';
}

export function updateNPCs(world, npcs, player, dt, rng, time) {
  const night = nightFactor(time);
  const events = [];
  for (const n of npcs) {
    if (n.flash > 0) n.flash -= dt;
    if (n.hostile && n.hp <= 0) continue;
    const d = Math.hypot(player.x - n.x, player.y - n.y);

    // Knockback from the player's sword decays quickly.
    if (n.knockX || n.knockY) {
      moveEntity(world, n, n.knockX, n.knockY, dt, 6);
      n.knockX *= Math.pow(0.001, dt);
      n.knockY *= Math.pow(0.001, dt);
      if (Math.abs(n.knockX) < 0.02) n.knockX = 0;
      if (Math.abs(n.knockY) < 0.02) n.knockY = 0;
    }

    if (n.hostile) {
      // After dark raiders notice you from further off and close faster:
      // the same camp is a fair fight at noon and a bad idea at midnight.
      const sight = 6 + night * 3.5;
      const speed = 2.6 + night * 1.1;
      n.attackCd -= dt;
      if (d < sight && d > 0.95) {
        moveEntity(world, n, (player.x - n.x) / d, (player.y - n.y) / d, dt, speed);
        continue;
      }
      if (d <= 0.95 && n.attackCd <= 0) {
        n.attackCd = 1.1;
        events.push({ type: 'raider-hit', npc: n, damage: Math.round(7 + night * 6) });
        continue;
      }
      if (d >= sight) {
        // Drift back toward the campfire when the player is gone.
        const hd = Math.hypot(n.home.x + 0.5 - n.x, n.home.y + 0.5 - n.y);
        if (hd > 2.5) {
          moveEntity(world, n, (n.home.x + 0.5 - n.x) / hd, (n.home.y + 0.5 - n.y) / hd, dt, 1.4);
          continue;
        }
      }
    }

    // Villagers (and idle raiders) wander around home, pausing to chat,
    // work or watch the road. At night villagers stay closer to home.
    if (n.wait > 0) { n.wait -= dt; n.moving = false; continue; }
    if (n.tx === null || Math.hypot(n.tx - n.x, n.ty - n.y) < 0.25) {
      const radius = n.hostile ? 2.4 : 4.2 - night * 1.8;
      n.tx = n.home.x + rng.range(-radius, radius) + 0.5;
      n.ty = n.home.y + rng.range(-radius, radius) + 0.5;
      n.wait = rng.range(1, 4.5);
      continue;
    }
    const dd = Math.hypot(n.tx - n.x, n.ty - n.y);
    moveEntity(world, n, (n.tx - n.x) / dd, (n.ty - n.y) / dd, dt, n.hostile ? 1.5 : 1.25);
  }
  return events;
}

// One sword swing: an arc in front of the player. Returns the raiders hit
// so the caller can spawn floaters, sounds and quest progress.
export function swingSword(npcs, player, damage = 14) {
  const hits = [];
  for (const n of npcs) {
    if (!n.hostile || n.hp <= 0) continue;
    const dx = n.x - player.x, dy = n.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 1.65) continue;
    const dot = d === 0 ? 1 : (dx * player.faceX + dy * player.faceY) / d;
    if (dot < 0.15 && d > 0.7) continue; // behind the player: no hit
    n.hp -= damage;
    n.flash = 0.18;
    n.knockX = (dx / (d || 1)) * 1.6;
    n.knockY = (dy / (d || 1)) * 1.6;
    hits.push({ npc: n, damage, killed: n.hp <= 0 });
  }
  return hits;
}

export function gainXp(player, amount) {
  const levelUps = [];
  player.xp += amount;
  while (player.xp >= player.level * 100) {
    player.xp -= player.level * 100;
    player.level += 1;
    player.maxHp += 20;
    player.hp = player.maxHp;
    levelUps.push(player.level);
  }
  return levelUps;
}
