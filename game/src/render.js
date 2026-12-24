// Canvas renderer. Everything is painted with 2D canvas paths — no image
// files — so the valley can be any seed and still look hand-placed:
// speckled grass, waving water, ploughed fields, roofed houses with lit
// windows at night, and landmark structures (shrine gate and bell, ruined
// columns, camp tents around a fire, a watchtower, a cave mouth).
// Decoration hashes tile coordinates, so it is stable frame to frame.
// Draw order: terrain, ground detail, structures sorted by depth with the
// actors, then light (day/night tint + lantern), then HUD and minimap.

import { T, tileAt } from './worldgen.js';
import { tileHash, clamp } from './rng.js';
import { nightFactor, phaseName } from './entities.js';

export const TILE = 36;

const GROUND = {
  [T.WATER]: '#2e6da8', [T.SAND]: '#ecd9a0', [T.GRASS]: '#62a95c',
  [T.FOREST]: '#4c8a4e', [T.MOUNTAIN]: '#8d929c', [T.SNOW]: '#e6edf4',
  [T.ROAD]: '#b98d5a', [T.VILLAGE]: '#7fb069', [T.BRIDGE]: '#9a7b55',
  [T.FIELD]: '#a9824e',
};
const ROOFS = ['#a33b2e', '#8a4a6d', '#3f6d8a', '#b07a3f', '#6d8a3f', '#7a3b2e'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTile(ctx, world, x, y, px, py, now, night) {
  const t = tileAt(world, x, y);
  const h1 = tileHash(x, y, 1);
  const h2 = tileHash(x, y, 2);
  const h3 = tileHash(x, y, 3);
  ctx.fillStyle = GROUND[t];
  ctx.fillRect(px, py, TILE + 1, TILE + 1);

  // Subtle checker mow pattern keeps large grass areas from reading flat.
  if ((t === T.GRASS || t === T.FOREST || t === T.VILLAGE) && (x + y) % 2 === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.fillRect(px, py, TILE + 1, TILE + 1);
  }

  switch (t) {
    case T.WATER: {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.6;
      const wave = Math.sin(now / 700 + x * 1.3 + y * 2.1) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 6 + h1 * 8, py + 12 + wave);
      ctx.quadraticCurveTo(px + 16 + h1 * 8, py + 8 + wave, px + 26 + h1 * 6, py + 12 + wave);
      ctx.stroke();
      if (h2 > 0.72) {
        ctx.beginPath();
        ctx.moveTo(px + 4 + h2 * 10, py + 26 - wave);
        ctx.quadraticCurveTo(px + 14 + h2 * 10, py + 22 - wave, px + 24 + h2 * 8, py + 26 - wave);
        ctx.stroke();
      }
      break;
    }
    case T.SAND: {
      ctx.fillStyle = 'rgba(160,125,70,0.5)';
      ctx.fillRect(px + 6 + h1 * 22, py + 8 + h2 * 20, 2.4, 2.4);
      ctx.fillRect(px + 4 + h3 * 24, py + 6 + h1 * 22, 2, 2);
      break;
    }
    case T.GRASS:
    case T.VILLAGE: {
      ctx.strokeStyle = 'rgba(30,90,40,0.55)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        const gx = px + 6 + tileHash(x, y, 10 + i) * 24;
        const gy = py + 12 + tileHash(x, y, 20 + i) * 18;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx - 2, gy - 6);
        ctx.moveTo(gx + 3, gy);
        ctx.lineTo(gx + 5, gy - 7);
        ctx.stroke();
      }
      if (h2 > 0.86) { // a scatter of wildflowers
        const cols = ['#f6e05e', '#f9a8d4', '#ffffff', '#c4b5fd'];
        ctx.fillStyle = cols[Math.floor(h3 * 4) % 4];
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(px + 7 + tileHash(x, y, 30 + i) * 22, py + 7 + tileHash(x, y, 40 + i) * 22, 2.1, 0, 7);
          ctx.fill();
        }
      }
      break;
    }
    case T.FIELD: {
      ctx.strokeStyle = 'rgba(90,60,30,0.55)';
      ctx.lineWidth = 2.4;
      for (let r = 0; r < 4; r++) {
        ctx.beginPath();
        ctx.moveTo(px + 2, py + 6 + r * 8);
        ctx.lineTo(px + TILE - 2, py + 6 + r * 8);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(120,190,90,0.8)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(px + 5 + tileHash(x, y, 50 + i) * 26, py + 4 + (i % 4) * 8, 2, 4);
      }
      break;
    }
    case T.ROAD: {
      ctx.fillStyle = 'rgba(120,90,55,0.45)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(px + 6 + tileHash(x, y, 60 + i) * 24, py + 6 + tileHash(x, y, 70 + i) * 24, 3.2, 2.2, h1, 0, 7);
        ctx.fill();
      }
      break;
    }
    case T.BRIDGE: {
      ctx.fillStyle = '#b08d5f';
      ctx.fillRect(px, py + 3, TILE + 1, TILE - 6);
      ctx.strokeStyle = 'rgba(90,60,30,0.7)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(px + i * 9, py + 3);
        ctx.lineTo(px + i * 9, py + TILE - 3);
        ctx.stroke();
      }
      ctx.fillStyle = '#7a5a35';
      ctx.fillRect(px, py + 1, TILE + 1, 3);
      ctx.fillRect(px, py + TILE - 4, TILE + 1, 3);
      break;
    }
    case T.MOUNTAIN:
    case T.SNOW: {
      // Peaks vary in height, offset and presence, so a range reads as
      // rock rather than wallpaper; quieter tiles get scree speckles.
      if (h3 < 0.3) {
        ctx.fillStyle = t === T.SNOW ? 'rgba(160,180,200,0.5)' : 'rgba(90,98,110,0.55)';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.ellipse(px + 6 + tileHash(x, y, 100 + i) * 24, py + 8 + tileHash(x, y, 110 + i) * 20, 3.4, 2.2, h1, 0, 7);
          ctx.fill();
        }
        break;
      }
      const peak = 5 + h1 * 9;
      const cxp = px + TILE / 2 + (h2 - 0.5) * 10;
      const halfW = 11 + h3 * 7;
      ctx.fillStyle = t === T.SNOW ? '#c3d0dd' : '#767d88';
      ctx.beginPath();
      ctx.moveTo(cxp - halfW, py + TILE - 3);
      ctx.lineTo(cxp, py + peak);
      ctx.lineTo(cxp + halfW, py + TILE - 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(cxp, py + peak);
      ctx.lineTo(cxp + halfW, py + TILE - 3);
      ctx.lineTo(cxp, py + TILE - 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cxp - 5.5, py + peak + 7.5);
      ctx.lineTo(cxp, py + peak);
      ctx.lineTo(cxp + 5.5, py + peak + 7.5);
      ctx.lineTo(cxp + 1.8, py + peak + 5.6);
      ctx.lineTo(cxp - 1.8, py + peak + 8.6);
      ctx.closePath();
      ctx.fill();
      break;
    }
    default:
      break;
  }
  void night;
}

// Trees, houses and landmark structures are drawn in a depth-sorted pass
// with the actors, so the player can walk "behind" a roof or a pine.
function drawTree(ctx, px, py, x, y) {
  const h = tileHash(x, y, 5);
  const cx = px + TILE / 2 + (h - 0.5) * 8;
  const base = py + TILE - 4;
  const pine = tileHash(x, y, 6) > 0.45;
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(cx, base, 13, 4.5, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#6d4a2b';
  ctx.fillRect(cx - 2.5, base - 10, 5, 10);
  if (pine) {
    const greens = ['#1e4d28', '#276335', '#2f7a3f'];
    for (let i = 0; i < 3; i++) {
      const wdt = 26 - i * 6;
      const top = base - 16 - i * 11;
      ctx.fillStyle = greens[i];
      ctx.beginPath();
      ctx.moveTo(cx - wdt / 2, top + 14);
      ctx.lineTo(cx, top - 6);
      ctx.lineTo(cx + wdt / 2, top + 14);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const blobs = [[0, -26, 15], [-11, -18, 11], [11, -18, 11], [0, -15, 12]];
    const greens = ['#2f7a3f', '#3f9a4f', '#57b25e', '#2c6e3a'];
    blobs.forEach(([dx, dy, r], i) => {
      ctx.fillStyle = greens[(i + Math.floor(h * 4)) % 4];
      ctx.beginPath();
      ctx.arc(cx + dx, base + dy, r, 0, 7);
      ctx.fill();
    });
    if (h > 0.7) { // fruit tree
      ctx.fillStyle = '#e53e3e';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(cx - 10 + tileHash(x, y, 80 + i) * 20, base - 30 + tileHash(x, y, 90 + i) * 16, 2.2, 0, 7);
        ctx.fill();
      }
    }
  }
}

function drawHouse(ctx, px, py, x, y, night, now) {
  const roof = ROOFS[Math.floor(tileHash(x, y, 7) * ROOFS.length) % ROOFS.length];
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(px + TILE / 2, py + TILE - 2, 17, 5, 0, 0, 7);
  ctx.fill();
  // Walls
  ctx.fillStyle = tileHash(x, y, 8) > 0.5 ? '#e8dcc3' : '#d9c8a8';
  ctx.fillRect(px + 5, py + 16, TILE - 10, TILE - 18);
  ctx.strokeStyle = 'rgba(110,80,50,0.6)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(px + 5, py + 16, TILE - 10, TILE - 18);
  // Roof with ridge shading
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(px + 1, py + 18);
  ctx.lineTo(px + TILE / 2, py + 2);
  ctx.lineTo(px + TILE - 1, py + 18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(px + TILE / 2, py + 2);
  ctx.lineTo(px + TILE - 1, py + 18);
  ctx.lineTo(px + TILE / 2, py + 18);
  ctx.closePath();
  ctx.fill();
  // Chimney and a curl of smoke by day
  const chx = px + TILE - 12;
  ctx.fillStyle = '#8a8f98';
  ctx.fillRect(chx, py + 4, 5, 9);
  if (night < 0.6) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 3; i++) {
      const drift = Math.sin(now / 900 + i * 1.7 + x) * 2.5;
      ctx.beginPath();
      ctx.arc(chx + 2.5 + drift + i * 2, py + 1 - i * 6 - (now / 240 + i * 3) % 5, 2.6 + i * 1.3, 0, 7);
      ctx.fill();
    }
  }
  // Door and windows — windows glow once dusk falls.
  ctx.fillStyle = '#6d4a2b';
  ctx.fillRect(px + TILE / 2 - 3.5, py + TILE - 13, 7, 11);
  ctx.fillStyle = night > 0.25 ? '#ffd166' : '#9fc7e8';
  ctx.fillRect(px + 8, py + 21, 6, 6);
  ctx.fillRect(px + TILE - 14, py + 21, 6, 6);
  if (night > 0.25) {
    ctx.fillStyle = 'rgba(255,209,102,0.20)';
    ctx.beginPath();
    ctx.arc(px + 11, py + 24, 13, 0, 7);
    ctx.arc(px + TILE - 11, py + 24, 13, 0, 7);
    ctx.fill();
  }
}

function drawPoi(ctx, poi, px, py, night, now, isObjective) {
  const cx = px + TILE / 2;
  const base = py + TILE;
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(cx, base - 2, 20, 6, 0, 0, 7);
  ctx.fill();

  if (poi.kind === 'shrine') {
    // Vermilion gate, stone lanterns and the great bronze bell.
    ctx.fillStyle = '#b33a2b';
    ctx.fillRect(cx - 29, base - 58, 7.5, 58);
    ctx.fillRect(cx + 21.5, base - 58, 7.5, 58);
    ctx.fillRect(cx - 36, base - 68, 72, 8.5);
    ctx.fillRect(cx - 29, base - 50, 58, 6);
    ctx.strokeStyle = '#5a3a1a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, base - 50);
    ctx.lineTo(cx, base - 38);
    ctx.stroke();
    const sway = Math.sin(now / 1100 + poi.id) * 2.2;
    ctx.fillStyle = '#c9a227';
    ctx.beginPath();
    ctx.moveTo(cx - 13 + sway, base - 14);
    ctx.quadraticCurveTo(cx - 14 + sway, base - 38, cx + sway, base - 39);
    ctx.quadraticCurveTo(cx + 14 + sway, base - 38, cx + 13 + sway, base - 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8a6d14';
    ctx.fillRect(cx - 14 + sway, base - 15, 28, 4);
    for (const sx of [-40, 40]) {
      ctx.fillStyle = '#9aa1ab';
      ctx.fillRect(cx + sx - 3, base - 16, 6, 16);
      ctx.fillRect(cx + sx - 5, base - 21, 10, 5);
      ctx.fillStyle = night > 0.2 ? '#ffd166' : '#cfd8e3';
      ctx.fillRect(cx + sx - 2.4, base - 15, 4.8, 5);
    }
  } else if (poi.kind === 'ruin') {
    ctx.fillStyle = '#b9bec7';
    const cols = [[-20, 34], [-7, 22], [7, 40], [19, 16]];
    for (const [dx, hgt] of cols) {
      ctx.fillRect(cx + dx - 3.5, base - hgt, 7, hgt);
      ctx.fillRect(cx + dx - 5, base - hgt - 4, 10, 4.5);
      ctx.fillStyle = 'rgba(70,80,60,0.5)';
      ctx.fillRect(cx + dx - 3.5, base - hgt + 6, 7, 3);
      ctx.fillStyle = '#b9bec7';
    }
    ctx.fillRect(cx - 24, base - 44, 30, 6); // surviving lintel
    ctx.fillStyle = '#9aa1ab';
    ctx.beginPath();
    ctx.ellipse(cx + 14, base - 4, 9, 4.5, 0.4, 0, 7);
    ctx.fill();
    // The lost cart, tipped beside the columns.
    ctx.save();
    ctx.translate(cx - 16, base - 6);
    ctx.rotate(-0.16);
    ctx.fillStyle = '#8a6238';
    ctx.fillRect(-13, -10, 26, 8);
    ctx.strokeStyle = '#5a3a1a';
    ctx.lineWidth = 2.4;
    for (const wx of [-8, 9]) {
      ctx.beginPath();
      ctx.arc(wx, 1, 5.5, 0, 7);
      ctx.stroke();
    }
    ctx.restore();
  } else if (poi.kind === 'camp') {
    // Two hide tents and a fire that never quite goes out.
    for (const [dx, scale] of [[-27, 1.25], [25, 1.05]]) {
      ctx.fillStyle = '#7a5c3e';
      ctx.beginPath();
      ctx.moveTo(cx + dx - 20 * scale, base - 2);
      ctx.lineTo(cx + dx, base - 44 * scale);
      ctx.lineTo(cx + dx + 20 * scale, base - 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#4a3520';
      ctx.beginPath();
      ctx.moveTo(cx + dx - 5 * scale, base - 2);
      ctx.lineTo(cx + dx, base - 24 * scale);
      ctx.lineTo(cx + dx + 5 * scale, base - 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(cx - 9, base - 5, 18, 4);
    const flicker = Math.sin(now / 90 + poi.id * 3) * 2 + Math.sin(now / 47) * 1.4;
    const flame = ctx.createRadialGradient(cx, base - 10, 1, cx, base - 10, 22 + flicker);
    flame.addColorStop(0, 'rgba(255,220,130,0.95)');
    flame.addColorStop(0.45, 'rgba(240,140,50,0.75)');
    flame.addColorStop(1, 'rgba(240,100,30,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.arc(cx, base - 10, 22 + flicker, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(cx - 5, base - 4);
    ctx.quadraticCurveTo(cx, base - 24 - flicker * 2, cx + 5, base - 4);
    ctx.closePath();
    ctx.fill();
    // A black banner and stolen crates: this camp taxes the road.
    ctx.strokeStyle = '#4a3520';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + 38, base);
    ctx.lineTo(cx + 38, base - 44);
    ctx.stroke();
    ctx.fillStyle = '#26262e';
    ctx.beginPath();
    const wave = Math.sin(now / 320 + poi.id) * 3;
    ctx.moveTo(cx + 38, base - 44);
    ctx.quadraticCurveTo(cx + 50, base - 42 + wave, cx + 58, base - 38 + wave);
    ctx.quadraticCurveTo(cx + 49, base - 34 + wave, cx + 38, base - 32);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e53e3e';
    ctx.beginPath();
    ctx.arc(cx + 46, base - 38 + wave * 0.6, 3.2, 0, 7);
    ctx.fill();
    for (const [dx, dy, s] of [[-42, -12, 13], [-30, -9, 10], [30, -10, 11]]) {
      ctx.fillStyle = '#a97c46';
      ctx.fillRect(cx + dx, base + dy - s, s, s);
      ctx.strokeStyle = 'rgba(90,60,30,0.8)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(cx + dx, base + dy - s, s, s);
      ctx.beginPath();
      ctx.moveTo(cx + dx, base + dy - s);
      ctx.lineTo(cx + dx + s, base + dy);
      ctx.stroke();
    }
  } else if (poi.kind === 'tower') {
    ctx.fillStyle = '#a8adb6';
    ctx.fillRect(cx - 11, base - 62, 22, 62);
    ctx.fillStyle = '#8d929c';
    for (let i = 0; i < 4; i++) ctx.fillRect(cx - 13 + i * 7, base - 70, 5, 9);
    ctx.fillRect(cx - 13, base - 63, 26, 4);
    ctx.fillStyle = night > 0.25 ? '#ffd166' : '#334155';
    ctx.fillRect(cx - 3, base - 52, 6, 9);
    ctx.fillRect(cx - 3, base - 34, 6, 9);
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(cx - 4.5, base - 14, 9, 14);
    ctx.strokeStyle = 'rgba(70,80,60,0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 11, base);
    ctx.quadraticCurveTo(cx - 6, base - 26, cx - 10, base - 44);
    ctx.stroke();
  } else if (poi.kind === 'cave') {
    ctx.fillStyle = '#767d88';
    ctx.beginPath();
    ctx.moveTo(cx - 26, base);
    ctx.quadraticCurveTo(cx - 24, base - 40, cx, base - 44);
    ctx.quadraticCurveTo(cx + 24, base - 40, cx + 26, base);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#14181f';
    ctx.beginPath();
    ctx.moveTo(cx - 12, base);
    ctx.quadraticCurveTo(cx - 11, base - 27, cx, base - 29);
    ctx.quadraticCurveTo(cx + 11, base - 27, cx + 12, base);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(cx - 14, base - 30, 7, 3.4, -0.5, 0, 7);
    ctx.fill();
  }

  // Name plate, and a bouncing marker when this is the current objective.
  ctx.font = '600 11.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const label = poi.name;
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(10,14,22,0.62)';
  roundRect(ctx, cx - tw / 2 - 7, base - 86, tw + 14, 18, 9);
  ctx.fill();
  ctx.fillStyle = isObjective ? '#ffd166' : '#e8eef7';
  ctx.fillText(label, cx, base - 73);
  if (isObjective) {
    const bob = Math.sin(now / 260) * 3.4;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(cx, base - 62 + bob);
    ctx.lineTo(cx - 6, base - 72 + bob);
    ctx.lineTo(cx + 6, base - 72 + bob);
    ctx.closePath();
    ctx.fill();
  }
  ctx.textAlign = 'left';
}

function drawActor(ctx, e, px, py, opts = {}) {
  const bob = e.moving ? Math.abs(Math.sin(e.walkPhase)) * 3.2 : Math.sin((opts.now || 0) / 600 + (e.id || 0)) * 0.7;
  const y = py - bob;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(px, py + 13, 11, 4.4, 0, 0, 7);
  ctx.fill();
  // Legs alternate with the walk cycle.
  const stride = e.moving ? Math.sin(e.walkPhase) * 5.5 : 0;
  ctx.strokeStyle = '#3a3f4a';
  ctx.lineWidth = 4.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px - 3.4, y + 6);
  ctx.lineTo(px - 3.4 + stride, py + 13);
  ctx.moveTo(px + 3.4, y + 6);
  ctx.lineTo(px + 3.4 - stride, py + 13);
  ctx.stroke();
  // Cloak / tunic body
  const cloak = e.flash > 0 ? '#ffffff' : (opts.cloak || e.cloak || '#4a6fa5');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(px - 9, y + 9);
  ctx.quadraticCurveTo(px - 10, y - 8, px, y - 10);
  ctx.quadraticCurveTo(px + 10, y - 8, px + 9, y + 9);
  ctx.quadraticCurveTo(px, y + 13, px - 9, y + 9);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(px - 1.6, y - 9, 3.2, 18);
  // Belt
  ctx.fillStyle = '#5a3a1a';
  ctx.fillRect(px - 8, y + 4.4, 16, 3);
  ctx.fillStyle = '#c9a227';
  ctx.fillRect(px - 2, y + 4.4, 4, 3);
  // Head, hair, eyes toward facing
  ctx.fillStyle = '#f2c99a';
  ctx.beginPath();
  ctx.arc(px, y - 15, 7.2, 0, 7);
  ctx.fill();
  ctx.fillStyle = opts.hair || (e.hostile ? '#2b2b2b' : '#5a3a1a');
  ctx.beginPath();
  ctx.arc(px, y - 17.4, 7.2, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(px, y - 13.5, px - 7.2, y - 17.4);
  ctx.fill();
  if (e.hostile) { // raider hood band
    ctx.fillStyle = '#8a2f2f';
    ctx.fillRect(px - 7.4, y - 19.5, 14.8, 3.6);
  }
  const lookX = e.dir === 'left' ? -2.4 : e.dir === 'right' ? 2.4 : 0;
  const lookY = e.dir === 'down' ? 1 : e.dir === 'up' ? -1.6 : 0;
  if (e.dir !== 'up') {
    ctx.fillStyle = '#22262e';
    ctx.beginPath();
    ctx.arc(px - 2.6 + lookX, y - 14.6 + lookY, 1.15, 0, 7);
    ctx.arc(px + 2.6 + lookX, y - 14.6 + lookY, 1.15, 0, 7);
    ctx.fill();
  }
  // Arms: swing with stride; the player's sword arm follows the swing arc.
  ctx.strokeStyle = cloak;
  ctx.lineWidth = 4.6;
  const armSwing = e.moving ? Math.sin(e.walkPhase) * 4.5 : 0;
  ctx.beginPath();
  ctx.moveTo(px - 8, y - 4);
  ctx.lineTo(px - 11, y + 4 - armSwing);
  ctx.stroke();
  if (opts.sword) {
    const ang = opts.swordAngle ?? 0.7;
    const hx = px + 9, hy = y - 2;
    ctx.beginPath();
    ctx.moveTo(px + 8, y - 4);
    ctx.lineTo(hx, hy + 4);
    ctx.stroke();
    ctx.save();
    ctx.translate(hx, hy + 4);
    ctx.rotate(ang);
    ctx.fillStyle = '#d7dee8';
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(21, -1.1);
    ctx.lineTo(25, 0);
    ctx.lineTo(21, 1.6);
    ctx.lineTo(0, 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c9a227';
    ctx.fillRect(-1.6, -4.4, 3, 9);
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(-6.4, -1.7, 5, 3.4);
    ctx.restore();
    if (opts.swingArc > 0) {
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * opts.swingArc})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(px, y, 30, ang - 1.15, ang + 0.25);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(px + 8, y - 4);
    ctx.lineTo(px + 11, y + 4 + armSwing);
    ctx.stroke();
  }
  // Name plate + role icon
  if (opts.label) {
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(opts.label).width;
    ctx.fillStyle = 'rgba(10,14,22,0.55)';
    roundRect(ctx, px - tw / 2 - 6, y - 38, tw + 12, 16, 8);
    ctx.fill();
    ctx.fillStyle = '#f2f6fc';
    ctx.fillText(opts.label, px, y - 26.5);
    ctx.textAlign = 'left';
  }
  if (opts.marker) {
    const bobM = Math.sin((opts.now || 0) / 240) * 2.6;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = 'rgba(90,60,0,0.85)';
    ctx.lineWidth = 3;
    ctx.strokeText(opts.marker, px, y - 42 + bobM);
    ctx.fillText(opts.marker, px, y - 42 + bobM);
    ctx.textAlign = 'left';
  }
  // HP bar for wounded raiders (and the player when hurt, in the HUD too)
  if (e.hostile && e.hp > 0 && e.hp < e.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(ctx, px - 15, y - 34, 30, 5.4, 2.7);
    ctx.fill();
    ctx.fillStyle = '#e53e3e';
    roundRect(ctx, px - 14, y - 33, 28 * clamp(e.hp / e.maxHp, 0, 1), 3.6, 1.8);
    ctx.fill();
  }
}

export function drawWorld(ctx, state, W, H, now) {
  const { world, player, npcs, time } = state;
  const night = nightFactor(time);
  // Camera follows the player but never shows the void beyond the valley:
  // at the rim it stops and the player walks toward the screen edge.
  const camX = clamp(player.x * TILE - W / 2, 0, Math.max(0, world.w * TILE - W));
  const camY = clamp(player.y * TILE - H / 2, 0, Math.max(0, world.h * TILE - H));
  state.screenX = player.x * TILE - camX;
  state.screenY = player.y * TILE - camY;
  const x0 = Math.max(0, Math.floor(camX / TILE) - 1);
  const y0 = Math.max(0, Math.floor(camY / TILE) - 1);
  const x1 = Math.min(world.w - 1, x0 + Math.ceil(W / TILE) + 3);
  const y1 = Math.min(world.h - 1, y0 + Math.ceil(H / TILE) + 3);

  ctx.fillStyle = '#1d4e6e';
  ctx.fillRect(0, 0, W, H);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      drawTile(ctx, world, x, y, x * TILE - camX, y * TILE - camY, now, night);
    }
  }

  // Depth-sorted pass: trees, houses, landmarks, actors.
  const drawables = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = tileAt(world, x, y);
      if (t === T.FOREST) drawables.push({ depth: y + 0.9, kind: 'tree', x, y });
      else if (t === T.VILLAGE) drawables.push({ depth: y + 0.95, kind: 'house', x, y });
      // Lone trees and bushes scatter the open grass so no field reads as
      // an empty green rectangle; they are decoration, never collision.
      else if (t === T.GRASS && tileHash(x, y, 15) > 0.958) {
        drawables.push({ depth: y + 0.9, kind: 'tree', x, y });
      } else if (t === T.GRASS && tileHash(x, y, 16) > 0.925) {
        drawables.push({ depth: y + 0.85, kind: 'bush', x, y });
      }
    }
  }
  const objective = state.quests?.objective();
  for (const poi of world.pois) {
    if (poi.x < x0 - 2 || poi.x > x1 + 2 || poi.y < y0 - 2 || poi.y > y1 + 2) continue;
    const isObj = objective && objective.x === poi.x && objective.y === poi.y;
    drawables.push({ depth: poi.y + 0.92, kind: 'poi', poi, isObj });
  }
  for (const n of npcs) {
    if (n.hostile && n.hp <= 0) continue;
    if (n.x < x0 - 1 || n.x > x1 + 2 || n.y < y0 - 1 || n.y > y1 + 2) continue;
    drawables.push({ depth: n.y, kind: 'npc', npc: n });
  }
  drawables.push({ depth: player.y, kind: 'player' });
  drawables.sort((a, b) => a.depth - b.depth);

  // Which villager carries the current talk objective?
  const talkRole = objective?.type === 'talk' ? objective.role : null;
  let nearestTalk = null;
  if (talkRole) {
    let best = 1e9;
    for (const n of npcs) {
      if (n.hostile || n.role !== talkRole) continue;
      const d = Math.hypot(n.x - player.x, n.y - player.y);
      if (d < best) { best = d; nearestTalk = n; }
    }
  }

  for (const d of drawables) {
    if (d.kind === 'tree') {
      drawTree(ctx, d.x * TILE - camX, d.y * TILE - camY, d.x, d.y);
    } else if (d.kind === 'bush') {
      const bx = d.x * TILE - camX + TILE / 2;
      const by = d.y * TILE - camY + TILE - 6;
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.beginPath();
      ctx.ellipse(bx, by + 2, 13, 4, 0, 0, 7);
      ctx.fill();
      const greens = ['#2f7a3f', '#3f9a4f', '#57b25e'];
      [[-8, -6, 9], [0, -11, 11], [8, -6, 9]].forEach(([dx, dy, r], i) => {
        ctx.fillStyle = greens[i];
        ctx.beginPath();
        ctx.arc(bx + dx, by + dy, r, 0, 7);
        ctx.fill();
      });
      if (tileHash(d.x, d.y, 17) > 0.55) {
        ctx.fillStyle = '#e53e3e';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(bx - 8 + tileHash(d.x, d.y, 120 + i) * 16, by - 14 + tileHash(d.x, d.y, 130 + i) * 10, 1.9, 0, 7);
          ctx.fill();
        }
      }
    } else if (d.kind === 'house') {
      drawHouse(ctx, d.x * TILE - camX, d.y * TILE - camY, d.x, d.y, night, now);
    } else if (d.kind === 'poi') {
      drawPoi(ctx, d.poi, d.poi.x * TILE - camX, d.poi.y * TILE - camY, night, now, d.isObj);
    } else if (d.kind === 'npc') {
      const n = d.npc;
      const label = n.hostile ? null : `${n.name}${n.role === 'shop' ? ' · shop' : ''}`;
      const marker = nearestTalk === n ? '!' : (n.role === 'shop' && Math.hypot(n.x - player.x, n.y - player.y) < 7 ? '$' : null);
      drawActor(ctx, n, n.x * TILE - camX, n.y * TILE - camY, { label, marker, now });
    } else {
      const swingT = player.swing > 0 ? 1 - player.swing / 0.22 : 0;
      const baseAng = Math.atan2(player.faceY, player.faceX);
      const swordAngle = player.swing > 0
        ? baseAng - 1.5 + swingT * 2.4
        : baseAng + 0.85;
      drawActor(ctx, player, state.screenX, state.screenY, {
        label: 'You', cloak: '#2b6cb0', hair: '#3a2a18', now,
        sword: true, swordAngle, swingArc: player.swing > 0 ? 1 - swingT : 0,
      });
    }
  }

  drawLight(ctx, state, W, H, night, now);
  drawParticles(ctx, state, W, H, now, night);
}

function drawLight(ctx, state, W, H, night, now) {
  // Dawn/dusk warm wash, then night darkness with a lantern cut-out.
  const time = state.time;
  const dusk = clamp(1 - Math.abs(((time * 24 + 6) % 24) - 18.6) / 1.6, 0, 1);
  const dawn = clamp(1 - Math.abs(((time * 24 + 6) % 24) - 6.4) / 1.6, 0, 1);
  const warm = Math.max(dusk, dawn) * 0.16;
  if (warm > 0.01) {
    ctx.fillStyle = `rgba(255,150,70,${warm.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (night <= 0.03) return;
  const oil = (state.player.inv['lantern-oil'] || 0) > 0 ? 1.35 : 1;
  const radius = (215 + Math.sin(now / 380) * 7) * oil;
  const cx = state.screenX ?? W / 2;
  const cy = state.screenY ?? H / 2;
  const grad = ctx.createRadialGradient(cx, cy, radius * 0.25, cx, cy, radius * 1.9);
  grad.addColorStop(0, 'rgba(8,12,38,0)');
  grad.addColorStop(0.55, `rgba(8,12,38,${(night * 0.38).toFixed(3)})`);
  grad.addColorStop(1, `rgba(6,9,34,${(night * 0.78).toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Lantern glow at the player's hand
  const glow = ctx.createRadialGradient(cx + 14, cy + 2, 2, cx + 14, cy + 2, 74 * oil);
  glow.addColorStop(0, `rgba(255,205,110,${(0.5 * night).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 90, cy - 90, 200, 200);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(cx + 14, cy + 2, 3.6, 0, 7);
  ctx.fill();
}

function drawParticles(ctx, state, W, H, now, night) {
  // Fireflies at night, drifting pollen by day — cheap, seeded by index so
  // they wander smoothly instead of teleporting.
  const count = night > 0.4 ? 42 : 22;
  for (let i = 0; i < count; i++) {
    const seedA = tileHash(i, 7, 3);
    const seedB = tileHash(i, 13, 4);
    const px = ((seedA * W + Math.sin(now / (1400 + seedB * 1200) + i * 2.4) * 46 + now / (90 + seedB * 60)) % (W + 40) + W + 40) % (W + 40) - 20;
    const py = seedB * H + Math.cos(now / (1100 + seedA * 900) + i * 1.7) * 30;
    if (night > 0.4) {
      const pulse = 0.35 + 0.65 * Math.abs(Math.sin(now / 620 + i * 1.93));
      ctx.fillStyle = `rgba(255,240,150,${(pulse * night).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, 2.1, 0, 7);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,240,0.5)';
      ctx.beginPath();
      ctx.arc(px, py, 1.5, 0, 7);
      ctx.fill();
    }
  }
  // Floating combat text
  if (state.floaters) {
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of state.floaters) {
      const age = (now - f.born) / 1000;
      if (age > 1.1) continue;
      const sx = (state.screenX ?? W / 2) + (f.x - state.player.x) * TILE;
      const sy = (state.screenY ?? H / 2) + (f.y - state.player.y) * TILE - 34 - age * 34;
      ctx.globalAlpha = clamp(1.15 - age, 0, 1);
      ctx.fillStyle = f.color || '#ffd166';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, sx, sy);
      ctx.fillText(f.text, sx, sy);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}

const MINIMAP_COLORS = {
  [T.WATER]: '#2e6da8', [T.SAND]: '#e3cd8f', [T.GRASS]: '#62a95c',
  [T.FOREST]: '#2f6b3a', [T.MOUNTAIN]: '#8d929c', [T.SNOW]: '#eef2f5',
  [T.ROAD]: '#d9b878', [T.VILLAGE]: '#c47b4a', [T.BRIDGE]: '#d9b878',
  [T.FIELD]: '#a9824e',
};

export function drawMinimap(ctx, state, W) {
  const { world, player, discovered } = state;
  const size = 156;
  const scale = size / world.w;
  const x = W - size - 14;
  const y = 14;
  ctx.fillStyle = 'rgba(8,12,20,0.72)';
  roundRect(ctx, x - 6, y - 6, size + 12, size + 30, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.5)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, x - 6, y - 6, size + 12, size + 30, 10);
  ctx.stroke();
  ctx.fillStyle = '#101c2c';
  ctx.fillRect(x, y, size, size);
  for (let ty = 0; ty < world.h; ty += 2) {
    for (let tx = 0; tx < world.w; tx += 2) {
      if (discovered && !discovered.has(ty * world.w + tx)) continue;
      ctx.fillStyle = MINIMAP_COLORS[tileAt(world, tx, ty)];
      ctx.fillRect(x + tx * scale, y + ty * scale, scale * 2 + 0.6, scale * 2 + 0.6);
    }
  }
  // Village names on the map once discovered nearby
  ctx.font = '600 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const v of world.villages) {
    if (discovered && !discovered.has(v.y * world.w + v.x)) continue;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x + v.x * scale, y + v.y * scale, 2.6, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 2.6;
    const labelX = clamp(x + v.x * scale, x + 30, x + size - 30);
    const labelY = Math.max(y + 11, y + v.y * scale - 5);
    ctx.strokeText(v.name, labelX, labelY);
    ctx.fillText(v.name, labelX, labelY);
  }
  const obj = state.quests?.objective();
  if (obj && obj.x !== undefined) {
    const pulse = 3.6 + Math.sin(performance.now() / 240) * 1.3;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(x + obj.x * scale, y + obj.y * scale, pulse, 0, 7);
    ctx.fill();
    ctx.strokeStyle = '#8a6d14';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x + player.x * scale, y + player.y * scale, 3.4, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#2b6cb0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#cfe0f2';
  ctx.font = '600 10.5px system-ui, sans-serif';
  ctx.fillText(`Valley map · seed ${state.seed}`, x + size / 2, y + size + 17);
  ctx.textAlign = 'left';
}

function bar(ctx, x, y, w, frac, color, label) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(ctx, x, y, w, 13, 6.5);
  ctx.fill();
  ctx.fillStyle = color;
  const fw = Math.max(0, Math.min(1, frac)) * (w - 3);
  if (fw > 2) {
    roundRect(ctx, x + 1.5, y + 1.5, fw, 10, 5);
    ctx.fill();
  }
  ctx.font = '700 9.5px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + 10);
  ctx.textAlign = 'left';
}

export function drawHUD(ctx, state, W, H) {
  const p = state.player;
  const night = nightFactor(state.time);
  // Status panel
  ctx.fillStyle = 'rgba(8,12,20,0.68)';
  roundRect(ctx, 12, 12, 252, 104, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.45)';
  ctx.lineWidth = 1.3;
  roundRect(ctx, 12, 12, 252, 104, 12);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(`Lv ${p.level}  Traveller`, 24, 36);
  ctx.fillStyle = '#f2f6fc';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${p.gold} gold`, 252, 36);
  ctx.textAlign = 'left';
  bar(ctx, 24, 46, 228, p.hp / p.maxHp, p.hp / p.maxHp > 0.3 ? '#e53e3e' : '#ff7847',
    `HP ${Math.ceil(p.hp)} / ${p.maxHp}`);
  bar(ctx, 24, 64, 228, p.stamina / 100, '#38b2a8', 'Stamina (Shift to sprint)');
  const xpNeed = p.level * 100;
  bar(ctx, 24, 82, 228, p.xp / xpNeed, '#9f7aea', `XP ${p.xp} / ${xpNeed} · potions ${p.inv.potion || 0} (Q)`);
  // Clock: a little sun/moon dial
  const cx = 292, cy = 40;
  ctx.fillStyle = 'rgba(8,12,20,0.68)';
  ctx.beginPath();
  ctx.arc(cx, cy, 27, 0, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.45)';
  ctx.stroke();
  const ang = (state.time - 0.25) * Math.PI * 2 - Math.PI / 2;
  const sx = cx + Math.cos(ang) * 17;
  const sy = cy + Math.sin(ang) * 17;
  ctx.fillStyle = night > 0.55 ? '#e8eef7' : '#ffd166';
  ctx.beginPath();
  ctx.arc(sx, sy, 6.4, 0, 7);
  ctx.fill();
  if (night > 0.55) {
    ctx.fillStyle = 'rgba(8,12,20,0.85)';
    ctx.beginPath();
    ctx.arc(sx + 3.4, sy - 2, 5.4, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#f2f6fc';
  ctx.font = '700 11.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(phaseName(state.time), cx, cy + 42);
  ctx.textAlign = 'left';
  if (night > 0.55) {
    ctx.fillStyle = 'rgba(255,120,90,0.95)';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Raiders hunt at night', cx, cy + 57);
    ctx.textAlign = 'left';
  }

  // Objective banner
  const q = state.quests?.current();
  const objText = state.quests ? state.quests.objectiveText(p) : '';
  ctx.font = '600 13.5px system-ui, sans-serif';
  const banner = q ? `${q.title} — ${objText}` : objText;
  const bw = Math.min(W - 40, ctx.measureText(banner).width + 44);
  ctx.fillStyle = 'rgba(8,12,20,0.66)';
  roundRect(ctx, W / 2 - bw / 2, H - 52, bw, 34, 17);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.5)';
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(W / 2 - bw / 2 + 17, H - 35, 5, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#f2f6fc';
  ctx.textAlign = 'center';
  ctx.fillText(banner, W / 2 + 9, H - 30.5);
  ctx.textAlign = 'left';

  if (state.toast && performance.now() < state.toast.until) {
    ctx.font = '600 14px system-ui, sans-serif';
    const tw = Math.min(W - 60, ctx.measureText(state.toast.text).width + 36);
    ctx.fillStyle = 'rgba(20,28,18,0.88)';
    roundRect(ctx, W / 2 - tw / 2, 128, tw, 36, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,220,140,0.6)';
    ctx.stroke();
    ctx.fillStyle = '#eaf7ea';
    ctx.textAlign = 'center';
    ctx.fillText(state.toast.text, W / 2, 151);
    ctx.textAlign = 'left';
  }
  drawMinimap(ctx, state, W);
}

export function drawDialogue(ctx, state, W, H) {
  const d = state.dialogue;
  if (!d) return;
  const bw = Math.min(680, W - 48);
  const bx = W / 2 - bw / 2;
  const by = H - 168;
  ctx.fillStyle = 'rgba(10,14,24,0.9)';
  roundRect(ctx, bx, by, bw, 96, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.65)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, bx, by, bw, 96, 14);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(d.name + (d.sub ? `  ·  ${d.sub}` : ''), bx + 20, by + 30);
  ctx.fillStyle = '#f2f6fc';
  ctx.font = '15.5px system-ui, sans-serif';
  wrapText(ctx, d.text, bx + 20, by + 56, bw - 40, 21, 2);
  ctx.fillStyle = 'rgba(207,224,242,0.75)';
  ctx.font = '600 11.5px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('E to continue', bx + bw - 18, by + 84);
  ctx.textAlign = 'left';
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = String(text).split(/\s+/);
  let line = '';
  let lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else {
      line = test;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

export function drawJournal(ctx, state, W, H) {
  ctx.fillStyle = 'rgba(5,8,14,0.72)';
  ctx.fillRect(0, 0, W, H);
  const bw = Math.min(620, W - 48);
  const bh = Math.min(520, H - 64);
  const bx = W / 2 - bw / 2;
  const by = H / 2 - bh / 2;
  ctx.fillStyle = '#f3e9d2';
  roundRect(ctx, bx, by, bw, bh, 14);
  ctx.fill();
  ctx.strokeStyle = '#8a6d3b';
  ctx.lineWidth = 2.4;
  roundRect(ctx, bx, by, bw, bh, 14);
  ctx.stroke();
  ctx.fillStyle = '#4a3520';
  ctx.font = '800 24px Georgia, serif';
  ctx.fillText('Traveller\u2019s Journal', bx + 30, by + 44);
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillStyle = '#7a5c3e';
  ctx.fillText(`Valley seed ${state.seed} · ${state.world.villages.map((v) => v.name).join(' · ')}`, bx + 30, by + 66);
  let y = by + 102;
  state.quests.chain.forEach((quest, i) => {
    const done = state.quests.done.includes(quest.id);
    const current = i === state.quests.idx;
    ctx.fillStyle = done ? '#6d8a5a' : current ? '#8a4a1a' : '#9a8a72';
    ctx.font = '800 16.5px Georgia, serif';
    ctx.fillText(`${done ? '\u2713' : current ? '\u25b8' : '\u00b7'}  ${quest.title}`, bx + 30, y);
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = '#7a5c3e';
    ctx.textAlign = 'right';
    ctx.fillText(`reward ${quest.reward.gold} gold`, bx + bw - 30, y);
    ctx.textAlign = 'left';
    y += 20;
    ctx.font = '13.5px Georgia, serif';
    ctx.fillStyle = done ? '#8a9a7a' : '#5a4632';
    if (current) {
      wrapText(ctx, quest.intro, bx + 48, y, bw - 92, 18, 3);
      y += 54;
      ctx.font = '700 13.5px system-ui, sans-serif';
      ctx.fillStyle = '#8a4a1a';
      wrapText(ctx, `Now: ${state.quests.objectiveText(state.player)}`, bx + 48, y, bw - 92, 18, 2);
      y += 30;
    } else {
      y += 8;
    }
    y += 16;
  });
  ctx.fillStyle = '#7a5c3e';
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('J or Esc to close · WASD move · Shift sprint · Space swing · E talk / explore · Q potion · K save · M mute', W / 2, by + bh - 22);
  ctx.textAlign = 'left';
}

export function drawShop(ctx, state, W, H, stock) {
  ctx.fillStyle = 'rgba(5,8,14,0.66)';
  ctx.fillRect(0, 0, W, H);
  const bw = Math.min(520, W - 48);
  const bh = 118 + stock.length * 62;
  const bx = W / 2 - bw / 2;
  const by = H / 2 - bh / 2;
  ctx.fillStyle = '#fdf6e3';
  roundRect(ctx, bx, by, bw, bh, 14);
  ctx.fill();
  ctx.strokeStyle = '#8a6d3b';
  ctx.lineWidth = 2.4;
  roundRect(ctx, bx, by, bw, bh, 14);
  ctx.stroke();
  ctx.fillStyle = '#4a3520';
  ctx.font = '800 22px Georgia, serif';
  ctx.fillText(`${state.shopkeeper?.name || 'Shop'} \u2014 village store`, bx + 28, by + 42);
  ctx.font = '700 13.5px system-ui, sans-serif';
  ctx.fillStyle = '#7a5c3e';
  ctx.fillText(`You carry ${state.player.gold} gold. Press 1\u2013${stock.length} to buy, Esc to leave.`, bx + 28, by + 66);
  stock.forEach((row, i) => {
    const ry = by + 86 + i * 62;
    const owned = state.player.inv[row.item] || 0;
    ctx.fillStyle = state.player.gold >= row.price ? '#fffdf4' : '#efe6d0';
    roundRect(ctx, bx + 20, ry, bw - 40, 52, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(138,109,59,0.55)';
    ctx.lineWidth = 1.3;
    roundRect(ctx, bx + 20, ry, bw - 40, 52, 10);
    ctx.stroke();
    ctx.fillStyle = '#8a4a1a';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(`${i + 1}`, bx + 38, ry + 33);
    ctx.fillStyle = '#4a3520';
    ctx.font = '700 15.5px system-ui, sans-serif';
    ctx.fillText(`${row.label}${owned ? `  (carrying ${owned})` : ''}`, bx + 66, ry + 24);
    ctx.font = '12.5px system-ui, sans-serif';
    ctx.fillStyle = '#7a5c3e';
    ctx.fillText(row.blurb, bx + 66, ry + 42);
    ctx.textAlign = 'right';
    ctx.font = '800 15.5px system-ui, sans-serif';
    ctx.fillStyle = state.player.gold >= row.price ? '#6d8a1a' : '#b03a2e';
    ctx.fillText(`${row.price} gold`, bx + bw - 38, ry + 33);
    ctx.textAlign = 'left';
  });
}

export function drawTitle(ctx, state, W, H, now) {
  // The live valley is the backdrop; a soft vignette carries the title.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(8,16,34,0.62)');
  grad.addColorStop(0.45, 'rgba(8,16,34,0.18)');
  grad.addColorStop(1, 'rgba(8,16,34,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('A N   O P E N - W O R L D   V A L L E Y', W / 2, H * 0.16);
  ctx.font = '800 58px Georgia, serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 18;
  ctx.fillText('Valley of the', W / 2, H * 0.16 + 62);
  ctx.fillStyle = '#ffd166';
  ctx.fillText('Shrine Bell', W / 2, H * 0.16 + 124);
  ctx.shadowBlur = 0;
  ctx.font = '16.5px Georgia, serif';
  ctx.fillStyle = '#e8eef7';
  const villages = state.world.villages.map((v) => v.name).join(' · ');
  ctx.fillText(`Five villages — ${villages} — one silent bell.`, W / 2, H * 0.16 + 160);
  ctx.fillText('Walk the roads, clear the raider camp, and ring it before the valley forgets its luck.', W / 2, H * 0.16 + 184);
  // Controls card
  const bw = Math.min(640, W - 48);
  const bx = W / 2 - bw / 2;
  const by = H * 0.62;
  ctx.fillStyle = 'rgba(8,12,20,0.74)';
  roundRect(ctx, bx, by, bw, 128, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)';
  ctx.stroke();
  ctx.fillStyle = '#f2f6fc';
  ctx.font = '600 14.5px system-ui, sans-serif';
  ctx.fillText('WASD / arrows — walk        Shift — sprint        Space / click — sword', W / 2, by + 36);
  ctx.fillText('E — talk, shop, explore        J — journal        Q — potion        K — save', W / 2, by + 62);
  ctx.fillStyle = '#ffb59a';
  ctx.fillText('After dark the raiders see further, run faster and hit harder. Mind your lantern.', W / 2, by + 90);
  ctx.fillStyle = 'rgba(207,224,242,0.8)';
  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillText(`Seed ${state.seed} — add ?seed=any-word to the address for a different valley`, W / 2, by + 112);
  const pulse = 0.72 + Math.sin(now / 380) * 0.28;
  ctx.fillStyle = `rgba(255,209,102,${pulse.toFixed(3)})`;
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText('Press Enter or tap to begin', W / 2, by + 172);
  ctx.textAlign = 'left';
}

export function drawEndScreen(ctx, state, W, H, won) {
  ctx.fillStyle = won ? 'rgba(20,30,14,0.66)' : 'rgba(30,10,10,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '800 46px Georgia, serif';
  ctx.fillStyle = won ? '#ffd166' : '#ffb59a';
  ctx.fillText(won ? 'The bell rings over the valley' : 'The road claims another traveller', W / 2, H * 0.36);
  ctx.font = '16.5px Georgia, serif';
  ctx.fillStyle = '#f2f6fc';
  const lines = won
    ? [
        'From Emberford to the far shore, every village hears it.',
        `Level ${state.player.level} · ${state.player.gold} gold · all four quests complete.`,
        'Keep roaming this valley, or start a new seed and a new story.',
      ]
    : [
        'The villagers carry you home by lantern light.',
        `You reached level ${state.player.level} and finished ${state.quests.done.length} of 4 quests.`,
        'Tip: fight camps by day, carry potions, and sprint (Shift) to break away.',
      ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, H * 0.36 + 44 + i * 28));
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(won ? 'Enter — keep exploring' : 'Enter — wake up in the village', W / 2, H * 0.36 + 168);
  ctx.textAlign = 'left';
}

export function drawTouchControls(ctx, state, W, H) {
  if (!state.touch.active) return;
  const { baseX, baseY, dx, dy } = state.touch;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.arc(baseX, baseY, 52, 0, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,209,102,0.85)';
  ctx.beginPath();
  ctx.arc(baseX + dx * 34, baseY + dy * 34, 23, 0, 7);
  ctx.fill();
  for (const [label, bx, by] of [['ATK', W - 64, H - 150], ['E', W - 140, H - 96]]) {
    ctx.fillStyle = 'rgba(8,12,20,0.55)';
    ctx.beginPath();
    ctx.arc(bx, by, 34, 0, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.6)';
    ctx.stroke();
    ctx.fillStyle = '#f2f6fc';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, bx, by + 5.5);
    ctx.textAlign = 'left';
  }
}
