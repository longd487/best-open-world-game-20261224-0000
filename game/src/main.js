// Valley of the Shrine Bell — game shell.
// Modes: title -> play, with journal (J) and shop overlays, a death screen
// that wakes you in the home village, and a bell-ringing ending that lets
// you keep roaming. ?seed=word grows a different valley; ?shot=name stages
// one of the four maker screenshots deterministically (see shots.json).

import { generateWorld, tileAt, T } from './worldgen.js';
import {
  makePlayer, spawnNPCs, moveEntity, updateNPCs, dialogueFor,
  swingSword, gainXp, nightFactor, SHOP_STOCK,
} from './entities.js';
import { makeQuestChain, QuestLog } from './quests.js';
import {
  drawWorld, drawHUD, drawDialogue, drawJournal, drawShop,
  drawTitle, drawEndScreen, drawTouchControls,
} from './render.js';
import { RNG, clamp } from './rng.js';
import { saveToStorage, loadFromStorage } from './save.js';
import { initAudio, toggleMute, sfx, startAmbience } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = params.get('seed') || 'first-bell';
const shot = params.get('shot');
const world = generateWorld(seed);
const rng = new RNG(seed + ':live');

export const state = {
  seed,
  world,
  player: makePlayer(world.spawn),
  npcs: spawnNPCs(world, seed),
  quests: new QuestLog(makeQuestChain(world)),
  time: 0.08, // just after dawn
  discovered: new Set(),
  toast: null,
  dialogue: null,
  floaters: [],
  mode: 'title',
  shopkeeper: null,
  touch: { active: false, baseX: 0, baseY: 0, dx: 0, dy: 0, id: null },
  stats: { swings: 0, raidersDown: 0, talks: 0, distance: 0 },
};

// Restore a save for this seed (never in screenshot staging).
if (!shot) {
  const saved = loadFromStorage();
  if (saved && saved.seed === seed) {
    Object.assign(state.player, saved.player);
    state.time = saved.time ?? state.time;
    state.quests = QuestLog.restore(makeQuestChain(world), saved.quests);
    state.discovered = new Set(saved.discovered || []);
    for (const id of saved.raidersDown || []) {
      const npc = state.npcs.find((n) => n.id === id);
      if (npc) npc.hp = 0;
    }
    if (state.quests.done.length) state.mode = 'play';
  }
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const keys = {};
let mouse = { x: 0, y: 0, down: false };

function toast(text, ms = 3800) {
  state.toast = { text, until: performance.now() + ms };
}
function floater(x, y, text, color = '#ffd166') {
  state.floaters.push({ x, y, text, color, born: performance.now() });
  if (state.floaters.length > 24) state.floaters.shift();
}
function say(name, sub, text) {
  state.dialogue = { name, sub, text };
}

function questAdvanced(result) {
  if (!result) return;
  if (result.quest) {
    const q = result.quest;
    const levels = gainXp(state.player, q.reward.xp || 0);
    sfx.questDone();
    sfx.coin();
    toast(`Quest complete: ${q.title} (+${q.reward.gold} gold, +${q.reward.xp} XP)`, 5200);
    floater(state.player.x, state.player.y - 1, `+${q.reward.gold} gold`);
    if (levels.length) {
      sfx.levelUp();
      floater(state.player.x, state.player.y - 1.8, `Level ${levels[levels.length - 1]}!`, '#c4b5fd');
    }
    if (q.id === 'q4') {
      sfx.bell();
      state.mode = 'won';
    } else {
      const next = state.quests.current();
      if (next) {
        setTimeout(() => {
          if (state.mode === 'play') say('New quest', next.giver, `${next.title} — ${next.intro}`);
        }, 900);
      }
    }
  } else if (result.stepDone) {
    sfx.questStep();
    toast(`Objective updated: ${state.quests.objectiveText(state.player)}`);
  } else if (result.progress !== undefined) {
    toast(`Raiders driven off: ${result.progress} of 3`);
  }
}

function nearestNpc(maxDist, filter) {
  const p = state.player;
  return state.npcs
    .filter((n) => (!n.hostile || n.hp > 0) && filter(n))
    .map((n) => ({ n, d: Math.hypot(n.x - p.x, n.y - p.y) }))
    .filter(({ d }) => d < maxDist)
    .sort((a, b) => a.d - b.d)[0]?.n || null;
}

function interact() {
  if (state.mode !== 'play') return;
  initAudio();
  const p = state.player;
  if (state.dialogue) { state.dialogue = null; return; }

  const villager = nearestNpc(1.9, (n) => !n.hostile);
  if (villager) {
    state.stats.talks++;
    if (villager.role === 'shop') {
      state.shopkeeper = villager;
      state.mode = 'shop';
      sfx.talk();
      return;
    }
    const night = nightFactor(state.time) > 0.55;
    say(villager.name, `${villager.village} · ${villager.role}`, dialogueFor(villager, rng, night));
    sfx.talk();
    questAdvanced(state.quests.advance({ type: 'talk', role: villager.role }, p));
    return;
  }

  const poi = world.pois.find((o) => Math.hypot(o.x + 0.5 - p.x, o.y + 0.5 - p.y) < 2.1);
  if (poi) {
    explorePoi(poi);
    return;
  }
  // Nothing nearby: describe where you stand, so E always answers.
  const t = tileAt(world, p.x, p.y);
  const village = world.villages.find((v) => Math.hypot(v.x - p.x, v.y - p.y) < 7);
  const where = village
    ? `You are in ${village.name}. ${state.quests.objectiveText(p)}`
    : t === T.FOREST ? 'Pines, birdsong, and a path that may not be a path. Follow the gold marker.'
    : t === T.ROAD || t === T.BRIDGE ? 'The road runs village to village. Roads are safe-ish; the wilds pay better.'
    : t === T.SAND ? 'Lake shore. The water is cold and entirely uninterested in you.'
    : 'Open valley. Check the journal (J) or follow the gold marker on the map.';
  say('The valley', phaseLabel(), where);
}

function phaseLabel() {
  return nightFactor(state.time) > 0.55 ? 'night — raiders hunt' : 'daylight';
}

function explorePoi(poi) {
  const p = state.player;
  const lines = {
    ruin: ['Broken columns and a tipped cart. Someone left in a hurry — or was made to.', 'cart-ledger'],
    shrine: ['The great bell hangs silent under its vermilion gate, green with age and waiting.', 'shrine-bell'],
    camp: ['Cold ash, hide tents, and a toll-board with prices nobody agreed to.', null],
    tower: ['From the tower door you can see three villages and every road between them.', null],
    cave: ['The cave breathes cold air. Something small skitters away from your lantern.', null],
  };
  const [text, item] = lines[poi.kind] || ['A landmark of the valley.', null];
  say(poi.name, 'landmark', text);
  if (item) {
    const before = state.quests.objective();
    const result = state.quests.advance({ type: 'fetch', item }, p);
    if (result) {
      if (item === 'shrine-bell') sfx.bell();
      questAdvanced(result);
    } else if (before?.item === item) {
      toast('Not yet — finish the current objective first.');
    }
  }
  // Small one-time finds reward leaving the road.
  if (!poi.looted && poi.kind !== 'camp') {
    poi.looted = true;
    const gold = 6 + Math.floor(rng.next() * 14);
    p.gold += gold;
    floater(poi.x + 0.5, poi.y, `+${gold} gold`);
    sfx.coin();
  }
}

function attack() {
  if (state.mode !== 'play') return;
  const p = state.player;
  if (p.swingCd > 0) return;
  initAudio();
  p.swing = 0.22;
  p.swingCd = 0.38;
  state.stats.swings++;
  sfx.swing();
  const hits = swingSword(state.npcs, p, 13 + p.level * 2);
  for (const hit of hits) {
    sfx.hit();
    floater(hit.npc.x, hit.npc.y - 0.6, `-${hit.damage}`, '#ffb59a');
    if (hit.killed) {
      state.stats.raidersDown++;
      const loot = 10 + Math.floor(rng.next() * 16);
      p.gold += loot;
      floater(hit.npc.x, hit.npc.y - 1.3, `Raider down +${loot} gold`, '#ffd166');
      sfx.coin();
      const levels = gainXp(p, 18);
      if (levels.length) { sfx.levelUp(); floater(p.x, p.y - 1.6, `Level ${levels[0]}!`, '#c4b5fd'); }
      questAdvanced(state.quests.advance({ type: 'clear' }, p));
    }
  }
}

function drinkPotion() {
  const p = state.player;
  if (state.mode !== 'play') return;
  if (p.hp >= p.maxHp) { toast('You are already at full health.'); return; }
  if ((p.inv.potion || 0) > 0) {
    p.inv.potion--;
    p.hp = clamp(p.hp + 50, 0, p.maxHp);
    floater(p.x, p.y - 1, '+50 HP', '#8be28b');
    sfx.potion();
  } else if ((p.inv.bread || 0) > 0) {
    p.inv.bread--;
    p.hp = clamp(p.hp + 20, 0, p.maxHp);
    floater(p.x, p.y - 1, '+20 HP (bread)', '#8be28b');
    sfx.potion();
  } else {
    toast('No potions left — a village shop sells them for 25 gold.');
    sfx.denied();
  }
}

function buy(index) {
  const row = SHOP_STOCK[index];
  if (!row) return;
  const p = state.player;
  if (p.gold < row.price) {
    toast(`Not enough gold for ${row.label} (${row.price}). Quests and landmarks pay.`);
    sfx.denied();
    return;
  }
  p.gold -= row.price;
  p.inv[row.item] = (p.inv[row.item] || 0) + 1;
  toast(`Bought ${row.label}. ${row.blurb}`);
  sfx.buy();
}

function die() {
  state.mode = 'dead';
  sfx.death();
}

function wakeInVillage() {
  const p = state.player;
  p.x = world.spawn.x + 0.5;
  p.y = world.spawn.y + 0.5;
  p.hp = Math.ceil(p.maxHp * 0.7);
  p.gold = Math.max(0, p.gold - 15);
  state.time = 0.1; // morning
  state.mode = 'play';
  say('The village', world.villages[0]?.name, 'You wake to soup, a bandage, and a 15-gold rescue bill. The bell still waits.');
}

// --- Input ---------------------------------------------------------------
addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  keys[key] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  initAudio();
  startAmbience(() => nightFactor(state.time));

  if (state.mode === 'title') {
    if (key === 'enter' || key === ' ') startGame();
    return;
  }
  if (state.mode === 'dead') {
    if (key === 'enter' || key === ' ') wakeInVillage();
    return;
  }
  if (state.mode === 'won') {
    if (key === 'enter' || key === ' ') { state.mode = 'play'; toast('Free roam: five villages, fourteen landmarks, one ringing bell.'); }
    return;
  }
  if (state.mode === 'journal') {
    if (key === 'j' || key === 'escape' || key === 'enter') state.mode = 'play';
    return;
  }
  if (state.mode === 'shop') {
    if (key === 'escape' || key === 'e') { state.mode = 'play'; state.shopkeeper = null; }
    else if (['1', '2', '3'].includes(key)) buy(Number(key) - 1);
    return;
  }
  // play mode
  if (key === 'e') interact();
  else if (key === ' ' || key === 'f') attack();
  else if (key === 'q') drinkPotion();
  else if (key === 'j') { state.mode = 'journal'; state.dialogue = null; }
  else if (key === 'm') toast(toggleMute() ? 'Sound off (M)' : 'Sound on (M)');
  else if (key === 'k') toast(saveToStorage(state) ? 'Saved. The seed regrows this exact valley.' : 'Save failed in this browser.');
  else if (key === 'escape') state.dialogue = null;
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function startGame() {
  state.mode = 'play';
  initAudio();
  startAmbience(() => nightFactor(state.time));
  const q = state.quests.current();
  if (q && !state.quests.done.length && state.quests.step === 0) {
    say(q.title, q.giver, q.intro);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  startAmbience(() => nightFactor(state.time));
  mouse = { x: e.clientX, y: e.clientY, down: true };
  if (state.mode === 'title') { startGame(); return; }
  if (state.mode === 'dead') { wakeInVillage(); return; }
  if (state.mode === 'won') { state.mode = 'play'; return; }
  if (state.mode !== 'play') return;
  if (e.pointerType === 'touch') {
    // Right-side buttons first, otherwise a floating joystick.
    if (Math.hypot(e.clientX - (innerWidth - 64), e.clientY - (innerHeight - 150)) < 44) { attack(); return; }
    if (Math.hypot(e.clientX - (innerWidth - 140), e.clientY - (innerHeight - 96)) < 44) { interact(); return; }
    state.touch = { active: true, baseX: e.clientX, baseY: e.clientY, dx: 0, dy: 0, id: e.pointerId };
    return;
  }
  // Mouse: face the click and swing toward it.
  const dx = e.clientX - innerWidth / 2;
  const dy = e.clientY - innerHeight / 2;
  const len = Math.hypot(dx, dy) || 1;
  state.player.faceX = dx / len;
  state.player.faceY = dy / len;
  state.player.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  attack();
});
canvas.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  if (state.touch.active && e.pointerId === state.touch.id) {
    const dx = e.clientX - state.touch.baseX;
    const dy = e.clientY - state.touch.baseY;
    const len = Math.hypot(dx, dy);
    const capped = Math.min(len, 52);
    state.touch.dx = len ? (dx / len) * (capped / 52) : 0;
    state.touch.dy = len ? (dy / len) * (capped / 52) : 0;
  }
});
const endPointer = (e) => {
  mouse.down = false;
  if (state.touch.active && e.pointerId === state.touch.id) {
    state.touch.active = false;
    state.touch.dx = 0;
    state.touch.dy = 0;
  }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// --- Screenshot staging ----------------------------------------------------
// ?shot=village|road|shrine|camp places the player, clock and quest state
// for the four maker screenshots in shots.json. It is the real game code
// rendering a real moment, staged the way a player could reach it.
function stageShot(name) {
  const p = state.player;
  const v = world.villages;
  const shrine = world.pois.find((o) => o.kind === 'shrine');
  const camp = world.pois.find((o) => o.kind === 'camp');
  state.mode = 'play';
  // Discover a generous area so the minimap reads as a travelled valley.
  const discoverAround = (cx, cy, r) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++)
        if (x >= 0 && y >= 0 && x < world.w && y < world.h) state.discovered.add(y * world.w + x);
  };
  for (const village of v) discoverAround(village.x, village.y, 13);
  discoverAround(shrine.x, shrine.y, 10);
  discoverAround(camp.x, camp.y, 10);

  if (name === 'village') {
    state.time = 0.06; // dawn
    p.x = v[0].x + 0.5;
    p.y = v[0].y + 2.5;
    p.dir = 'up'; p.faceX = 0; p.faceY = -1;
    const giver = state.npcs.find((n) => !n.hostile && n.role === 'quest' && n.village === v[0].name);
    if (giver) { giver.x = p.x + 1.7; giver.y = p.y - 1.5; giver.dir = 'down'; }
    // Spread the rest of the village so nobody stands inside the player.
    const spots = [[-2.6, -0.8], [-3.8, 0.9], [3.1, 0.7], [-1.4, -3.1], [2.2, -3.4]];
    state.npcs
      .filter((n) => !n.hostile && n.village === v[0].name && n !== giver)
      .forEach((n, i) => {
        const [ox, oy] = spots[i % spots.length];
        n.x = p.x + ox;
        n.y = p.y + oy;
        n.dir = ox < 0 ? 'right' : 'left';
      });
    say(giver?.name || 'Mira', `${v[0].name} · quest`,
      'The road is not safe since the camp appeared, and the shrine bell has gone silent. Will you walk the valley for us?');
  } else if (name === 'road') {
    state.time = 0.22; // late morning
    state.quests.idx = 0;
    state.quests.step = 1;
    const a = v[0], b = v[1];
    // Stand on the L-road's corner leg, looking along it.
    p.x = b.x + 0.5;
    p.y = a.y + (b.y > a.y ? 6.5 : -5.5);
    if (tileAt(world, p.x, p.y) !== T.ROAD && tileAt(world, p.x, p.y) !== T.BRIDGE) {
      p.x = a.x + (b.x > a.x ? 7.5 : -6.5);
      p.y = a.y + 0.5;
    }
    p.dir = b.y > a.y ? 'down' : 'up';
    p.faceX = 0; p.faceY = b.y > a.y ? 1 : -1;
    p.gold = 86;
    toast(`The road to ${b.name} — bridges, forests and one gold marker`, 60000);
  } else if (name === 'shrine') {
    state.time = 0.78; // night, lantern lit
    state.quests.idx = 3;
    state.quests.step = 1;
    state.quests.done = ['q1', 'q2', 'q3'];
    p.x = shrine.x + 0.5;
    p.y = shrine.y + 3.2;
    p.dir = 'up'; p.faceX = 0; p.faceY = -1;
    p.level = 3; p.gold = 214; p.inv.potion = 3; p.inv['lantern-oil'] = 1;
    say('The Shrine of the Bell', 'landmark',
      'The great bell hangs silent under its vermilion gate. One pull of the rope, and five villages will hear it.');
  } else if (name === 'camp') {
    state.time = 0.52; // dusk
    state.quests.idx = 2;
    state.quests.step = 0;
    state.quests.done = ['q1', 'q2'];
    state.quests.progress = { q3: 1 };
    p.x = camp.x - 2.4;
    p.y = camp.y + 3.1;
    p.dir = 'right'; p.faceX = 0.9; p.faceY = -0.44;
    p.hp = 72; p.level = 2; p.gold = 132;
    p.swing = 0.13;
    const raiders = state.npcs.filter((n) => n.hostile && n.campName === camp.name);
    raiders.forEach((r, i) => {
      r.x = camp.x + [-0.6, 1.9, 3.4][i] + 0.5;
      r.y = camp.y + [2.2, 1.5, 3.2][i];
      r.dir = 'left';
      if (i === 0) { r.hp = 18; r.flash = 0.15; }
    });
    floater(camp.x - 0.1, camp.y + 1.4, '-17', '#ffb59a');
    toast('Clear the Camp — raiders driven off: 1 of 3. By day, if you are wise.', 60000);
  }
}
if (shot) {
  stageShot(shot);
  // A staged screenshot is a paused moment: freeze the world and the
  // animation clock so raiders do not wander out of the composition and
  // the sword stays mid-swing. Floaters are reborn just before the freeze.
  state.shotNow = performance.now() + 650;
  for (const f of state.floaters) f.born = state.shotNow - 380;
  if (state.toast) state.toast.until = state.shotNow + 60000;
}

// --- Main loop -------------------------------------------------------------
let last = performance.now();
let stepSoundAt = 0;
const helpEl = document.getElementById('help');
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (shot) now = state.shotNow;
  if (helpEl) helpEl.style.opacity = state.mode === 'play' ? '1' : '0';
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const W = canvas.width;
  const H = canvas.height;
  const p = state.player;

  if (state.mode === 'play' && !shot) {
    let dx = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
    let dy = (keys['s'] || keys['arrowdown'] ? 1 : 0) - (keys['w'] || keys['arrowup'] ? 1 : 0);
    if (state.touch.active) { dx = state.touch.dx; dy = state.touch.dy; }
    const len = Math.hypot(dx, dy);
    const sprinting = (keys['shift'] || len > 0.92) && p.stamina > 1 && len > 0.1;
    const speed = sprinting ? 7.4 : 5.1;
    if (len > 0.1) {
      const nx = dx / Math.max(1, len);
      const ny = dy / Math.max(1, len);
      const beforeX = p.x, beforeY = p.y;
      moveEntity(world, p, nx, ny, dt, speed * Math.min(1, len + 0.25));
      state.stats.distance += Math.hypot(p.x - beforeX, p.y - beforeY);
      if (sprinting) p.stamina = clamp(p.stamina - dt * 26, 0, 100);
      if (now > stepSoundAt) { sfx.step(); stepSoundAt = now + (sprinting ? 240 : 340); }
      if (state.dialogue && Math.hypot(p.x - beforeX, p.y - beforeY) > 0) state.dialogue = null;
    } else {
      p.moving = false;
    }
    if (!sprinting) p.stamina = clamp(p.stamina + dt * 17, 0, 100);
    p.swing = Math.max(0, p.swing - dt);
    p.swingCd = Math.max(0, p.swingCd - dt);
    p.hurtCd = Math.max(0, p.hurtCd - dt);
    // Slow regeneration out of danger keeps exploration forgiving.
    if (p.hp > 0 && p.hp < p.maxHp) p.hp = clamp(p.hp + dt * 0.55, 0, p.maxHp);

    const events = updateNPCs(world, state.npcs, p, dt, rng, state.time);
    for (const ev of events) {
      if (ev.type === 'raider-hit' && p.hurtCd <= 0) {
        p.hurtCd = 0.55;
        p.hp -= ev.damage;
        floater(p.x, p.y - 1.2, `-${ev.damage} HP`, '#ff8a7a');
        sfx.hurt();
        if (p.hp <= 0) { p.hp = 0; die(); }
      }
    }

    state.time = (state.time + dt / 240) % 1; // a full day in four minutes
    for (let y = -9; y <= 9; y++) {
      for (let x = -9; x <= 9; x++) {
        if (x * x + y * y > 81) continue;
        const tx = Math.floor(p.x + x);
        const ty = Math.floor(p.y + y);
        if (tx >= 0 && ty >= 0 && tx < world.w && ty < world.h) {
          state.discovered.add(ty * world.w + tx);
        }
      }
    }
    const objective = state.quests.objective();
    if (objective?.type === 'visit') {
      questAdvanced(state.quests.advance({ type: 'visit', x: p.x, y: p.y }, p));
    }
    state.floaters = state.floaters.filter((f) => now - f.born < 1200);
  } else if (state.mode === 'title') {
    // Slow pan across the home village behind the title.
    const v = world.villages[0];
    p.x = v.x + 0.5 + Math.sin(now / 9000) * 3.4;
    p.y = v.y + 2.6 + Math.cos(now / 11000) * 1.6;
    p.moving = false;
    updateNPCs(world, state.npcs, p, dt, rng, state.time);
  }

  drawWorld(ctx, state, W, H, now);
  if (state.mode === 'title') {
    drawTitle(ctx, state, W, H, now);
  } else {
    drawHUD(ctx, state, W, H);
    drawDialogue(ctx, state, W, H);
    if (state.mode === 'journal') drawJournal(ctx, state, W, H);
    if (state.mode === 'shop') drawShop(ctx, state, W, H, SHOP_STOCK);
    if (state.mode === 'dead') drawEndScreen(ctx, state, W, H, false);
    if (state.mode === 'won') drawEndScreen(ctx, state, W, H, true);
    drawTouchControls(ctx, state, W, H);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for local verification (serve + headless checks); harmless in play.
window.__shrineBell = state;
