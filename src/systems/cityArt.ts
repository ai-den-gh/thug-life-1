import Phaser from 'phaser';
import { DISTRICTS, TILE } from '../config';
import { BLOCK_H, BLOCK_W, BX, BY, CITY_COLS, ROAD, STREET_ROWS, type Building } from './cityMap';
import type { Light } from './Lighting';

/**
 * City buildings seen from above at a slight angle: a rooftop (tar, gravel or slate, with parapets,
 * vents, chimneys, skylights and the odd water tower) and, along the street side, a front with
 * upper windows (some lit), a cornice, and a ground floor of doors and shopfronts under awnings.
 */

const ROOFS = ['#5a5a66', '#6a5e50', '#4e5a60', '#7a6450', '#5e6a60', '#6a5a66', '#7a4a3a', '#4a5a7a'];
const AWNINGS = [['#a8302a', '#e8dcc0'], ['#2a5a3a', '#e8dcc0'], ['#2a3a6a', '#d8c8a0'], ['#8a6a1a', '#f0e0b0'], ['#5a2a4a', '#e0c8d0']];
const FRONT_H = 44; // px of the building's south edge drawn as its street front

type Ctx = CanvasRenderingContext2D;

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v + amt))));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function rect(ctx: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function roof(ctx: Ctx, w: number, h: number, rand: () => number): void {
  const base = ROOFS[Math.floor(rand() * ROOFS.length)];
  rect(ctx, '#15121a', 0, 0, w, h);
  rect(ctx, shade(base, 26), 1, 1, w - 2, h - 1); // parapet
  rect(ctx, shade(base, -30), 3, 3, w - 6, 1); // parapet inner shadow
  rect(ctx, base, 4, 4, w - 8, h - 6);
  // the roofing itself: gravel, slate shingles, ribbed tin or tar paper
  const kind = Math.floor(rand() * 4);
  if (kind === 0) {
    for (let i = 0; i < (w * h) / 14; i++) {
      const v = rand();
      rect(ctx, shade(base, v < 0.33 ? -18 : v < 0.66 ? 14 : 28), 4 + rand() * (w - 10), 4 + rand() * (h - 8), 1, 1);
    }
  } else if (kind === 1) {
    for (let y = 4, r = 0; y < h - 3; y += 5, r++) {
      rect(ctx, shade(base, -22), 4, y + 4, w - 8, 1);
      rect(ctx, shade(base, 12), 4, y, w - 8, 1);
      for (let x = 4 + (r % 2) * 5; x < w - 4; x += 10) rect(ctx, shade(base, -22), x, y, 1, 4);
    }
  } else if (kind === 2) {
    for (let x = 6; x < w - 5; x += 6) { rect(ctx, shade(base, 22), x, 4, 2, h - 7); rect(ctx, shade(base, -18), x + 2, 4, 1, h - 7); }
  } else {
    for (let y = 8; y < h - 4; y += 12) { rect(ctx, shade(base, -14), 4, y, w - 8, 1); rect(ctx, shade(base, 8), 4, y + 1, w - 8, 1); }
    for (let i = 0; i < (w * h) / 60; i++) rect(ctx, shade(base, rand() < 0.5 ? -9 : 8), 4 + rand() * (w - 10), 4 + rand() * (h - 8), 2, 1);
    // a puddle or two
    for (let i = 0; i < 2; i++) if (rand() < 0.5) rect(ctx, shade(base, -26), 8 + rand() * (w - 30), 8 + rand() * (h - 20), 14, 5);
  }
  // light along the top, shade along the left: a sense of height
  rect(ctx, 'rgba(255,240,210,0.10)', 4, 4, w - 8, 2);
  rect(ctx, 'rgba(0,0,0,0.12)', 4, 4, 2, h - 6);
  // a seam where two roof sections meet
  if (w > 120 && rand() < 0.6) rect(ctx, shade(base, -16), 4, 4 + Math.floor(rand() * (h - 12)), w - 8, 2);
  const spot = (sw: number, sh: number): [number, number] => [6 + rand() * Math.max(1, w - 12 - sw), 6 + rand() * Math.max(1, h - 10 - sh)];
  // vents
  for (let i = 0; i < 1 + Math.floor(rand() * 3); i++) {
    const [x, y] = spot(8, 8);
    rect(ctx, '#15121a', x, y, 8, 8);
    rect(ctx, '#8a8a90', x + 1, y + 1, 6, 6);
    rect(ctx, '#3a3a40', x + 2, y + 2, 4, 4);
  }
  // air-handling boxes
  if (rand() < 0.6) {
    const [x, y] = spot(18, 12);
    rect(ctx, '#15121a', x, y, 18, 12);
    rect(ctx, '#a8a8a0', x + 1, y + 1, 16, 10);
    for (let k = 0; k < 4; k++) rect(ctx, '#78787a', x + 3 + k * 4, y + 3, 2, 6);
  }
  // chimney with a sooty top
  if (rand() < 0.7) {
    const [x, y] = spot(10, 12);
    rect(ctx, '#15121a', x, y, 10, 12);
    rect(ctx, '#8a4a32', x + 1, y + 1, 8, 10);
    rect(ctx, '#6a3424', x + 1, y + 5, 8, 1);
    rect(ctx, '#1c1418', x + 2, y + 2, 6, 3);
  }
  // skylight
  if (rand() < 0.45) {
    const [x, y] = spot(20, 14);
    rect(ctx, '#15121a', x, y, 20, 14);
    rect(ctx, '#7a8a9a', x + 1, y + 1, 18, 12);
    rect(ctx, '#b8c8d8', x + 2, y + 2, 7, 4);
    rect(ctx, '#15121a', x + 9, y + 1, 2, 12);
  }
  // roof hatch
  if (rand() < 0.5) {
    const [x, y] = spot(12, 12);
    rect(ctx, '#15121a', x, y, 12, 12);
    rect(ctx, '#5a5048', x + 1, y + 1, 10, 10);
    rect(ctx, '#6e6458', x + 2, y + 2, 8, 2);
  }
  // a water tower on the taller blocks
  if (h > 110 && rand() < 0.35) {
    const [x, y] = spot(30, 30);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(x + 18, y + 20, 15, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#15121a';
    ctx.beginPath(); ctx.arc(x + 15, y + 15, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a5434';
    ctx.beginPath(); ctx.arc(x + 15, y + 15, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8e6440';
    ctx.beginPath(); ctx.arc(x + 15, y + 15, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a3c24';
    ctx.beginPath(); ctx.moveTo(x + 15, y + 6); ctx.lineTo(x + 20, y + 15); ctx.lineTo(x + 10, y + 15); ctx.fill();
  }
}

/** The street front: returns the lit windows (canvas coordinates) so the city can glow them at night. */
function front(ctx: Ctx, w: number, top: number, wall: string, trim: string, rand: () => number, doorAt: number): { x: number; y: number }[] {
  const lit: { x: number; y: number }[] = [];
  const hue = shade(wall, Math.floor(rand() * 30) - 15);
  rect(ctx, '#15121a', 0, top, w, FRONT_H);
  rect(ctx, hue, 1, top, w - 2, FRONT_H - 1);
  // brick courses, with staggered joints and the odd darker brick
  for (let y = top + 3, r = 0; y < top + FRONT_H - 2; y += 4, r++) {
    rect(ctx, shade(hue, -16), 1, y, w - 2, 1);
    for (let x = 1 + (r % 2) * 4; x < w - 1; x += 8) rect(ctx, shade(hue, -16), x, y + 1, 1, 3);
    for (let x = 2; x < w - 8; x += 8) if (rand() < 0.12) rect(ctx, shade(hue, rand() < 0.5 ? -9 : 10), x + (r % 2) * 4, y + 1, 7, 3);
  }
  // a downspout at one end
  rect(ctx, shade(trim, -20), w - 5, top + 3, 2, FRONT_H - 5);
  // cornice along the roofline
  rect(ctx, shade(trim, 20), 0, top, w, 3);
  rect(ctx, trim, 0, top + 3, w, 2);
  // upper floor windows
  const step = 16;
  const n = Math.max(1, Math.floor((w - 8) / step));
  const off = (w - n * step) / 2 + 4;
  for (let i = 0; i < n; i++) {
    const x = off + i * step;
    const on = rand() < 0.4;
    rect(ctx, '#15121a', x - 1, top + 7, 10, 11);
    rect(ctx, on ? '#f0d478' : '#2a3448', x, top + 8, 8, 9);
    rect(ctx, on ? '#fff0b0' : '#46546a', x + 1, top + 9, 3, 3);
    rect(ctx, '#15121a', x, top + 12, 8, 1);
    rect(ctx, shade(trim, 10), x - 1, top + 18, 10, 2); // sill
    if (on) lit.push({ x: x + 4, y: top + 12 });
  }
  // ground floor: a shopfront under an awning, or a plain door
  const g = top + 22;
  const shop = rand() < 0.65 && w >= 80;
  const doorX = doorAt;
  if (shop) {
    const [a1, a2] = AWNINGS[Math.floor(rand() * AWNINGS.length)];
    const sx = 6;
    const sw = w - 12;
    rect(ctx, '#15121a', sx - 1, g + 4, sw + 2, FRONT_H - 26);
    rect(ctx, '#e8c870', sx, g + 5, sw, FRONT_H - 28); // lit shop window
    for (let x = sx + 10; x < sx + sw; x += 14) rect(ctx, '#15121a', x, g + 5, 1, FRONT_H - 28);
    lit.push({ x: sx + sw / 2, y: g + 10 });
    // striped awning casting a shadow
    rect(ctx, 'rgba(0,0,0,0.35)', sx, g + 5, sw, 3);
    for (let x = sx - 2; x < sx + sw + 2; x += 6) rect(ctx, (Math.floor((x - sx) / 6) % 2) ? a2 : a1, x, g - 2, 6, 7);
    rect(ctx, '#15121a', sx - 2, g + 5, sw + 4, 1);
    for (let x = sx - 2; x < sx + sw + 2; x += 6) rect(ctx, a1, x + 2, g + 5, 2, 2); // scalloped edge
  }
  // the door, under a little lamp
  rect(ctx, '#15121a', doorX - 1, g + 3, 13, FRONT_H - 25);
  rect(ctx, '#15121a', doorX + 3, g - 3, 5, 4);
  rect(ctx, '#ffe090', doorX + 4, g - 2, 3, 2);
  lit.push({ x: doorX + 5, y: g });
  rect(ctx, '#5e3820', doorX, g + 4, 11, FRONT_H - 26);
  rect(ctx, '#7a4a2a', doorX + 1, g + 5, 9, 4);
  rect(ctx, '#f0c040', doorX + 8, g + 11, 2, 2);
  rect(ctx, '#8a8088', doorX - 2, top + FRONT_H - 3, 15, 2); // step
  return lit;
}

/** Draw every building and return lights for the lit windows. */
export function drawCityBuildings(scene: Phaser.Scene, buildings: Building[], district: string): Light[] {
  const pal = DISTRICTS[district] ?? Object.values(DISTRICTS)[0];
  const lights: Light[] = [];
  const walls = [pal.wall, '#a8603c', '#8a8a80', '#b89870', '#7a5a4a'];
  buildings.forEach((b, i) => {
    const key = `citybld_${district}_${i}`;
    const w = b.w * TILE;
    const h = b.h * TILE;
    if (!scene.textures.exists(key)) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      const rand = rng(b.style + 1);
      roof(ctx, w, h - FRONT_H + 4, rand);
      const wall = walls[Math.floor(rand() * walls.length)];
      const lit = front(ctx, w, h - FRONT_H, wall, pal.trim, rand, b.door * TILE + 10);
      scene.textures.addCanvas(key, c);
      scene.registry.set(`${key}_lit`, lit);
    }
    scene.add.image(b.x * TILE, b.y * TILE, key).setOrigin(0).setDepth(-90);
    for (const l of (scene.registry.get(`${key}_lit`) as { x: number; y: number }[]) ?? []) {
      lights.push({ x: b.x * TILE + l.x, y: b.y * TILE + l.y, r: 26, a: 0.55 });
    }
  });
  return lights;
}

/**
 * Paint on the streets: a dashed yellow centre line down every road, stop lines before each crossing,
 * and zebra crosswalks across every arm of it.
 */
export function drawRoadMarkings(scene: Phaser.Scene): void {
  const g = scene.add.graphics().setDepth(-95);
  const W = CITY_COLS * TILE;
  const H = STREET_ROWS * TILE;
  const R = ROAD * TILE;
  for (let by = 0; by <= BY; by++) {
    const y = by * BLOCK_H * TILE + R / 2;
    for (let bx = 0; bx <= BX; bx++) {
      const from = bx * BLOCK_W * TILE + R + 18;
      const to = Math.min(W, (bx + 1) * BLOCK_W * TILE - 18);
      for (let x = from; x < to; x += 24) g.fillStyle(0xd8b040, 0.85).fillRect(x, y - 1, 12, 2);
    }
  }
  for (let bx = 0; bx <= BX; bx++) {
    const x = bx * BLOCK_W * TILE + R / 2;
    for (let by = 0; by <= BY; by++) {
      const from = by * BLOCK_H * TILE + R + 18;
      const to = Math.min(H, (by + 1) * BLOCK_H * TILE - 18);
      for (let y = from; y < to; y += 24) g.fillStyle(0xd8b040, 0.85).fillRect(x - 1, y, 2, 12);
    }
  }
  // crosswalks and stop lines around each crossing
  for (let by = 0; by <= BY; by++) {
    for (let bx = 0; bx <= BX; bx++) {
      const x0 = bx * BLOCK_W * TILE;
      const y0 = by * BLOCK_H * TILE;
      g.fillStyle(0xe8e0d0, 0.7);
      for (let k = 4; k < R - 2; k += 8) {
        if (y0 > 0) g.fillRect(x0 + k, y0 - 14, 5, 12); // north arm
        if (y0 + R < H) g.fillRect(x0 + k, y0 + R + 2, 5, 12); // south arm
        if (x0 > 0) g.fillRect(x0 - 14, y0 + k, 12, 5); // west arm
        if (x0 + R < W) g.fillRect(x0 + R + 2, y0 + k, 12, 5); // east arm
      }
    }
  }
}
