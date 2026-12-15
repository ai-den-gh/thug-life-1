import Phaser from 'phaser';
import { DISTRICTS, TILE } from '../config';

/**
 * A detail layer painted over the tile map: it gives walls height (a dark top, brick only on the face
 * toward the camera), shades the floor where it meets a wall, breaks up the tile grid, and scatters
 * cracks, stains, litter, drains and (in the rain) puddles. Painted once, in 1024px chunks.
 */

// tile kinds, as MissionScene numbers them
const YARD = 0, WALL = 1, ROAD = 2, WALK = 3, WOOD = 4, WATER = 5, CARPET = 6, CHECKER = 7;
const CHUNK = 32; // tiles per chunk side

type Ctx = CanvasRenderingContext2D;

function rgb(hexColor: string, amt = 0): string {
  const n = parseInt(hexColor.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** A small seeded random, so a level looks the same every time. */
function rng(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function drawDecor(scene: Phaser.Scene, data: number[][], district: string, rain: boolean, seed: string): void {
  const rows = data.length;
  const cols = data[0]?.length ?? 0;
  const pal = DISTRICTS[district] ?? DISTRICTS['Brick Row'];
  const at = (x: number, y: number): number => (y < 0 || y >= rows || x < 0 || x >= cols ? WALL : data[y][x]);
  const isFloor = (k: number): boolean => k !== WALL && k !== WATER;
  // Chunks are painted when the camera comes near and thrown away when it leaves, so a big city
  // only ever holds the few around you. Each chunk's random detail is seeded by its position.
  type Chunk = { cx: number; cy: number; img: Phaser.GameObjects.Image | null; key: string };
  const chunks: Chunk[] = [];
  for (let cy = 0; cy < rows; cy += CHUNK) for (let cx = 0; cx < cols; cx += CHUNK) chunks.push({ cx, cy, img: null, key: `decor_${seed}_${cx}_${cy}` });
  const paintChunk = (ch: Chunk): void => {
    const { cx, cy } = ch;
    const rand = rng(`${seed}:${cx}:${cy}`);
    const w = Math.min(CHUNK, cols - cx);
    const h = Math.min(CHUNK, rows - cy);
    const c = document.createElement('canvas');
    c.width = w * TILE;
    c.height = h * TILE;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    for (let ty = cy; ty < cy + h; ty++) {
      for (let tx = cx; tx < cx + w; tx++) {
        const k = data[ty][tx];
        const px = (tx - cx) * TILE;
        const py = (ty - cy) * TILE;
        if (k === WALL) { wall(ctx, px, py, at, tx, ty, pal); continue; }
        if (k === WATER) { water(ctx, px, py, rand, at(tx, ty - 1)); continue; }
        floorTone(ctx, px, py, k, rand);
        detail(ctx, px, py, k, rand, rain);
        contactShadow(ctx, px, py, at, tx, ty, isFloor);
      }
    }
    if (scene.textures.exists(ch.key)) scene.textures.remove(ch.key);
    scene.textures.addCanvas(ch.key, c);
    ch.img = scene.add.image(cx * TILE, cy * TILE, ch.key).setOrigin(0).setDepth(-98);
  };
  const span = CHUNK * TILE;
  const keep = (): void => {
    const v = scene.cameras.main.worldView;
    let painted = 0;
    for (const ch of chunks) {
      const x = ch.cx * TILE;
      const y = ch.cy * TILE;
      const near = x < v.right + span / 2 && x + span > v.x - span / 2 && y < v.bottom + span / 2 && y + span > v.y - span / 2;
      const far = x > v.right + span * 1.5 || x + span < v.x - span * 1.5 || y > v.bottom + span * 1.5 || y + span < v.y - span * 1.5;
      // at most one new chunk a frame, so walking into a new area never hitches
      if (near && !ch.img && painted < 1) { paintChunk(ch); painted++; }
      else if (far && ch.img) { ch.img.destroy(); ch.img = null; scene.textures.remove(ch.key); }
      if (ch.img) ch.img.setVisible(x < v.right && x + span > v.x && y < v.bottom && y + span > v.y);
    }
  };
  // paint what's around the start straight away
  scene.events.on('postupdate', keep);
  scene.events.once('shutdown', () => {
    scene.events.off('postupdate', keep);
    for (const ch of chunks) if (ch.img) { ch.img.destroy(); scene.textures.remove(ch.key); }
  });
  for (let i = 0; i < 4; i++) keep();
}

/** Walls in 3/4 view: a dark top on the mass of the wall, a brick face only where it faces the camera. */
function wall(ctx: Ctx, px: number, py: number, at: (x: number, y: number) => number, tx: number, ty: number, pal: { wall: string; trim: string }): void {
  const below = at(tx, ty + 1);
  const top = rgb(pal.trim, -18);
  if (below === WALL) {
    // the top of the wall: flat, dark, with a little texture
    ctx.fillStyle = top;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = rgb(pal.trim, -8);
    for (let i = 0; i < 3; i++) ctx.fillRect(px + ((tx * 7 + i * 11) % 28), py + ((ty * 5 + i * 9) % 28), 3, 1);
  } else {
    // the face: a cap along the top, brick below darkening toward the floor
    ctx.fillStyle = top;
    ctx.fillRect(px, py, TILE, 7);
    ctx.fillStyle = rgb(pal.wall, 50);
    ctx.fillRect(px, py + 7, TILE, 1);
    const g = ctx.createLinearGradient(0, py + 8, 0, py + TILE);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = g;
    ctx.fillRect(px, py + 8, TILE, TILE - 8);
    ctx.fillStyle = 'rgba(10,6,12,0.7)';
    ctx.fillRect(px, py + TILE - 2, TILE, 2);
  }
  // edges where the wall ends beside the floor
  const l = at(tx - 1, ty);
  const r = at(tx + 1, ty);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  if (l !== WALL) ctx.fillRect(px, py, 2, TILE);
  if (r !== WALL) ctx.fillRect(px + TILE - 2, py, 2, TILE);
  if (at(tx, ty - 1) !== WALL) { ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(px, py, TILE, 1); }
}

function water(ctx: Ctx, px: number, py: number, rand: () => number, above: number): void {
  // depth: darker away from the edge, a pale line where it laps the shore
  if (above !== WATER) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(px, py, TILE, 6);
    ctx.fillStyle = 'rgba(200,230,255,0.35)';
    ctx.fillRect(px, py + 6, TILE, 1);
  }
  ctx.fillStyle = 'rgba(160,200,240,0.18)';
  for (let i = 0; i < 2; i++) ctx.fillRect(px + Math.floor(rand() * 24), py + 8 + Math.floor(rand() * 20), 4 + Math.floor(rand() * 5), 1);
}

/** Every tile a shade lighter or darker than its neighbours, so the grid doesn't read as wallpaper. */
function floorTone(ctx: Ctx, px: number, py: number, k: number, rand: () => number): void {
  if (k === CHECKER || k === CARPET) return;
  const v = rand() - 0.5;
  ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v * 0.07})` : `rgba(0,0,0,${-v * 0.12})`;
  ctx.fillRect(px, py, TILE, TILE);
}

function detail(ctx: Ctx, px: number, py: number, k: number, rand: () => number, rain: boolean): void {
  const r = rand();
  const x = px + 3 + Math.floor(rand() * 22);
  const y = py + 3 + Math.floor(rand() * 22);
  if (k === YARD || k === ROAD) {
    if (rain && r < 0.1) puddle(ctx, x, y, rand);
    else if (r < 0.2) crack(ctx, x, y, rand);
    else if (r < 0.27) stain(ctx, x, y, rand, k === ROAD ? 'rgba(10,10,14,0.35)' : 'rgba(40,30,20,0.22)');
    else if (r < 0.31 && k === YARD) litter(ctx, x, y, rand);
    else if (r < 0.315 && k === YARD) drain(ctx, px + 10, py + 12);
  } else if (k === WALK) {
    if (rain && r < 0.08) puddle(ctx, x, y, rand);
    else if (r < 0.14) crack(ctx, x, y, rand);
    else if (r < 0.2) litter(ctx, x, y, rand);
    else if (r < 0.24) stain(ctx, x, y, rand, 'rgba(60,50,40,0.18)');
  } else if (k === WOOD) {
    if (r < 0.12) stain(ctx, x, y, rand, 'rgba(40,20,8,0.22)');
    else if (r < 0.2) { ctx.fillStyle = 'rgba(30,14,6,0.6)'; ctx.fillRect(x, y, 1, 1); ctx.fillRect(x + 6, y, 1, 1); } // nail heads
  } else if (k === CARPET) {
    if (r < 0.1) stain(ctx, x, y, rand, 'rgba(30,0,8,0.25)');
  } else if (k === CHECKER) {
    if (r < 0.15) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x, y, 6 + Math.floor(rand() * 6), 1); } // scuffs
  }
}

/** Darker where the floor meets a wall: a deep band under a wall face, thinner at the sides. */
function contactShadow(ctx: Ctx, px: number, py: number, at: (x: number, y: number) => number, tx: number, ty: number, isFloor: (k: number) => boolean): void {
  if (!isFloor(at(tx, ty))) return;
  if (at(tx, ty - 1) === WALL) {
    const g = ctx.createLinearGradient(0, py, 0, py + 12);
    g.addColorStop(0, 'rgba(0,0,0,0.42)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px, py, TILE, 12);
  }
  for (const [dx, x0, x1] of [[-1, px, px + 7], [1, px + TILE, px + TILE - 7]] as const) {
    if (at(tx + dx, ty) !== WALL) continue;
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.3)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x1), py, 7, TILE);
  }
  if (at(tx, ty + 1) === WALL) { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(px, py + TILE - 3, TILE, 3); }
}

function crack(ctx: Ctx, x: number, y: number, rand: () => number): void {
  ctx.fillStyle = 'rgba(20,18,24,0.45)';
  let cx = x, cy = y;
  const n = 4 + Math.floor(rand() * 6);
  for (let i = 0; i < n; i++) {
    ctx.fillRect(cx, cy, 1, 1);
    cx += rand() < 0.6 ? 1 : 0;
    cy += rand() < 0.5 ? 1 : rand() < 0.5 ? -1 : 0;
    if (i === 2 && rand() < 0.5) ctx.fillRect(cx, cy + 1, 1, 2); // a branch
  }
}

function stain(ctx: Ctx, x: number, y: number, rand: () => number, color: string): void {
  ctx.fillStyle = color;
  const w = 5 + Math.floor(rand() * 8);
  const h = 3 + Math.floor(rand() * 4);
  ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillRect(x + 1, y, w - 2, h);
}

function puddle(ctx: Ctx, x: number, y: number, rand: () => number): void {
  const w = 9 + Math.floor(rand() * 10);
  const h = 4 + Math.floor(rand() * 3);
  ctx.fillStyle = 'rgba(40,52,70,0.55)';
  ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillRect(x + 2, y, w - 4, h);
  // the sky in it, and a rim
  ctx.fillStyle = 'rgba(170,190,215,0.35)';
  ctx.fillRect(x + 2, y + 1, Math.max(2, Math.floor(w / 3)), 1);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(x + 2, y + h, w - 4, 1);
}

function litter(ctx: Ctx, x: number, y: number, rand: () => number): void {
  const kind = rand();
  if (kind < 0.4) {
    // a scrap of newspaper, flattened by the weather
    ctx.fillStyle = 'rgba(196,188,168,0.55)';
    ctx.fillRect(x, y + 1, 6, 3);
    ctx.fillRect(x + 1, y, 4, 5);
    ctx.fillStyle = 'rgba(120,112,96,0.35)';
    ctx.fillRect(x + 1, y + 2, 4, 1);
  } else if (kind < 0.7) {
    // a cigarette end
    ctx.fillStyle = 'rgba(235,230,215,0.9)';
    ctx.fillRect(x, y, 2, 1);
    ctx.fillStyle = 'rgba(200,120,50,0.9)';
    ctx.fillRect(x + 2, y, 1, 1);
  } else {
    // a bottle cap / a dropped leaf
    ctx.fillStyle = kind < 0.85 ? 'rgba(180,150,60,0.8)' : 'rgba(120,80,40,0.7)';
    ctx.fillRect(x, y, 2, 2);
  }
}

function drain(ctx: Ctx, x: number, y: number): void {
  // a grate set flush in the ground
  ctx.fillStyle = 'rgba(16,16,22,0.55)';
  ctx.fillRect(x, y, 12, 6);
  ctx.fillStyle = 'rgba(120,120,130,0.35)';
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 1 + i * 3, y + 1, 1, 4);
}
