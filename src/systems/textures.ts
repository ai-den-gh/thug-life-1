import Phaser from 'phaser';
import charactersData from '../data/characters.json';
import { DISTRICTS, TILE } from '../config';
import { heroSprite } from './heroArt';
import { SPRITES } from './spriteData';
import { makeFilmRig, makeHand, makeSleeve, makeSpriteCharacter, makeSpriteVehicle, type FilmRig } from './sprites';

const useSheetVehicles = true;

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function shade(hexColor: string, amt: number): string {
  const n = parseInt(hexColor.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function rect(ctx: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function speckle(ctx: Ctx, x: number, y: number, w: number, h: number, base: string, n: number, amt: number): void {
  for (let i = 0; i < n; i++) rect(ctx, shade(base, (Math.random() - 0.5) * amt), x + Math.floor(Math.random() * w), y + Math.floor(Math.random() * h), 1 + Math.floor(Math.random() * 2), 1);
}

export interface CharLook {
  body: string; coat: string; skin: string; hat: string;
  hatStyle?: 'fedora' | 'cap' | 'none' | 'cloche';
  hair?: string;
  extra?: 'glasses' | 'mustache' | 'badge';
  style?: 'suit' | 'dress';
}

const OUTLINE = [28, 22, 34];

/** Add a 1px dark outline around every opaque pixel of a region. */
function outline(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  const solid = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < w && j < h && d[(j * w + i) * 4 + 3] > 200;
  const mark: number[] = [];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (solid(i, j)) continue;
      if (solid(i - 1, j) || solid(i + 1, j) || solid(i, j - 1) || solid(i, j + 1)) mark.push((j * w + i) * 4);
    }
  }
  for (const k of mark) { d[k] = OUTLINE[0]; d[k + 1] = OUTLINE[1]; d[k + 2] = OUTLINE[2]; d[k + 3] = 255; }
  ctx.putImageData(img, x, y);
}

/** Named cast members without their own sheet portrait wear a pedestrian sprite. */
const CAST_ART: Record<string, string> = {
  morrow: 'morrow', sal: 'sal', nicky: 'nicky', haines: 'haines', brennan: 'brennan', ada: 'ada', lucy: 'lucy', rosa: 'rosa', lena: 'lena',
  cop: 'cop', artie: 'ped_bartender', lisk: 'ped_businessman', izzy: 'ped_oldman', joey: 'ped_newsboy', draftclerk: 'ped_businessman',
  conductor: 'ped_porter', fbi: 'ped_traveler', croupier: 'ped_dealer', dockhand: 'ped_dockworker', patron: 'ped_richgent', singer: 'ped_clubsinger',
  goon: 'goon', thug: 'thug',
};
/** Enemy type -> sheet sprite. */
const ENEMY_ART: Record<string, string> = {
  guard: 'ped_porter', cop: 'cop', sergeant: 'brennan', ferro: 'thug', ferroTommy: 'thug', thug: 'thug', thugBlackjack: 'thug',
  goon: 'goon', goonTommy: 'goon', goonShotgun: 'goon', outfit: 'goon', nicky: 'nicky', sal: 'sal', gman: 'ped_traveler',
};
const PEDS = Object.keys(SPRITES).filter((k) => k.startsWith('ped_'));

/** Resolve a character texture key to sheet art: heroes, cast, enemies, then pedestrians for everyone else. */
function spriteForKey(key: string) {
  if (!key.startsWith('char_')) return null;
  const id = key.slice(5);
  const hero = heroSprite(id);
  if (hero) return hero;
  if (ENEMY_ART[id]) return SPRITES[ENEMY_ART[id]];
  const m = /^(cast|npc|cut)_(.+)$/.exec(id);
  if (!m) return null;
  const name = m[2];
  if (CAST_ART[name]) return SPRITES[CAST_ART[name]];
  if (SPRITES[name]) return SPRITES[name];
  if (/cop|police|officer/.test(name)) return SPRITES.cop;
  for (const [k, v] of Object.entries(CAST_ART)) if (name.startsWith(k)) return SPRITES[v];
  for (const ped of PEDS) if (name.includes(ped.slice(4))) return SPRITES[ped];
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return SPRITES[PEDS[n % PEDS.length]];
}

/**
 * Cute action-survivor style chibi, 32x48 per frame, seen from the front at a slight top-down angle:
 * a big round head with dot eyes, a tiny body, stubby legs, thick dark outline and flat bright colors.
 * Faces right; flipped in game. 3 frames: idle, step A, step B.
 */
export function makeCharacter(scene: Phaser.Scene, key: string, look: CharLook): void {
  if (scene.textures.exists(key)) return;
  const art = spriteForKey(key);
  if (art) { makeSpriteCharacter(scene, key, art); return; }
  const W = 32;
  const H = 48;
  const [c, ctx] = canvas(W * 3, H);
  const hair = look.hair ?? '#3a2818';
  const dress = look.style === 'dress';
  /** Pixel-crisp filled ellipse (no anti-aliasing so the outline pass stays clean). */
  const oval = (o: number, cx: number, cy: number, rx: number, ry: number, col: string, y0 = -99, y1 = 99): void => {
    ctx.fillStyle = col;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      if (y < y0 || y > y1) continue;
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) ctx.fillRect(o + x, y, 1, 1);
      }
    }
  };
  const legs: [number, number][] = [[0, 0], [-2, 1], [1, -2]];
  const bob = [0, -1, -1];
  for (let f = 0; f < 3; f++) {
    const o = f * W;
    const b = bob[f];
    // long hair sits behind everything
    if (dress) oval(o, 15, 22 + b, 12, 13, hair);
    // stubby legs
    const [l1, l2] = legs[f];
    rect(ctx, look.body, o + 11, 38 + b, 4, 6 + l1 - b);
    rect(ctx, look.body, o + 17, 38 + b, 4, 6 + l2 - b);
    rect(ctx, '#2a2228', o + 10, 43 + l1, 5, 2);
    rect(ctx, '#2a2228', o + 17, 43 + l2, 5, 2);
    // body: round little torso, dresses flare into a skirt
    if (dress) {
      oval(o, 16, 36 + b, 9, 6, look.coat);
      oval(o, 16, 31 + b, 6, 5, look.coat);
    } else {
      oval(o, 16, 33 + b, 7, 7, look.coat);
      rect(ctx, '#f4f0e8', o + 15, 27 + b, 3, 4);
      rect(ctx, shade(look.coat, -35), o + 16, 28 + b, 1, 4);
    }
    // hands
    oval(o, 8, 34 + b + (f === 1 ? -1 : 0), 2.6, 2.6, look.skin);
    oval(o, 24, 34 + b + (f === 2 ? -1 : 0), 2.6, 2.6, look.skin);
    if (look.extra === 'badge') rect(ctx, '#ffd040', o + 12, 31 + b, 2, 2);
    // big head
    const hy = 18 + b;
    oval(o, 16, hy, 11, 10, look.skin);
    // hair / hats
    const hs = look.hatStyle ?? 'fedora';
    if (hs === 'fedora') {
      oval(o, 16, hy - 6, 9, 6, look.hat, -99, hy - 6);
      rect(ctx, look.hat, o + 7, hy - 6, 18, 2);
      rect(ctx, shade(look.hat, 45), o + 8, hy - 5, 16, 1);
      oval(o, 16, hy - 5, 14, 2.2, look.hat);
    } else if (hs === 'cap') {
      oval(o, 16, hy - 3, 11, 8, look.hat, -99, hy - 4);
      rect(ctx, shade(look.hat, -30), o + 18, hy - 4, 10, 2);
    } else if (hs === 'cloche') {
      oval(o, 16, hy - 2, 12, 9, look.hat, -99, hy - 3);
      rect(ctx, '#ff6a8a', o + 6, hy - 5, 4, 2);
    } else {
      oval(o, 16, hy - 3, 11, 8, hair, -99, hy - 5);
      rect(ctx, hair, o + 5, hy - 5, 4, 4);
    }
    // the face: just dots
    const ey = hy + 2;
    rect(ctx, '#1c1622', o + 17, ey, 2, 2);
    rect(ctx, '#1c1622', o + 23, ey, 2, 2);
    if (look.extra === 'glasses') rect(ctx, '#1c1622', o + 19, ey, 4, 1);
    if (look.extra === 'mustache') rect(ctx, '#3a2414', o + 18, ey + 4, 6, 1);
  }
  outline(ctx, 0, 0, W * 3, H);
  // soft round shadow under the feet, not outlined
  ctx.globalCompositeOperation = 'destination-over';
  for (let f = 0; f < 3; f++) oval(f * W, 16, 45.5, 10, 2.5, 'rgba(0,0,0,0.28)');
  ctx.globalCompositeOperation = 'source-over';
  const tex = scene.textures.addCanvas(key, c)!;
  for (let f = 0; f < 3; f++) tex.add(f, 0, f * W, 0, W, H);
  scene.anims.create({ key: key + '_walk', frames: [1, 0, 2, 0].map((frame) => ({ key, frame })), frameRate: 8, repeat: -1 });
}

type LookData = { body: string; coat: string; skin: string; hat: string; hair?: string; hatStyle?: CharLook['hatStyle']; extra?: CharLook['extra']; style?: CharLook['style'] };

/** Named cast members (Morrow, Ada, Lucy...) from characters.json "cast". */
/** The fist that holds this character's gun (texture key). */
export function handKey(scene: Phaser.Scene, key: string): string {
  return makeHand(scene, spriteForKey(key));
}

/** The coat sleeve for a character's arm reaching to a gun. */
export function sleeveKey(scene: Phaser.Scene, key: string): string {
  return makeSleeve(scene, spriteForKey(key));
}

/** The ending-film rig for a character texture key (null when it isn't drawn from the sprite sheets). */
export function filmRig(scene: Phaser.Scene, key: string): FilmRig | null {
  const art = spriteForKey(key);
  return art ? makeFilmRig(scene, key, art) : null;
}

export function castLook(id: string): CharLook | null {
  const c = (charactersData as unknown as { cast: Record<string, LookData & { scale?: number }> }).cast[id];
  return c ? { ...c } : null;
}

export function lookFor(id: string): CharLook {
  const p = (charactersData.playable as unknown as Record<string, LookData>)[id];
  if (p) return { ...p };
  const e = (charactersData.enemies as unknown as Record<string, { color: string; hat: string; faction: string; skin?: string; hair?: string; extra?: CharLook['extra'] }>)[id];
  if (e) return { body: '#e8e0d0', coat: e.color, skin: e.skin ?? '#e0a878', hat: e.hat, hair: e.hair, hatStyle: e.faction === 'cop' ? 'cap' : 'fedora', extra: e.extra ?? (e.faction === 'cop' ? 'badge' : undefined) };
  return { body: '#e8e0d0', coat: '#5a6a8a', skin: '#e0a878', hat: '#2a2a30' };
}

export function charKey(id: string, look?: CharLook): string {
  return look ? `char_${id}_${look.coat.slice(1)}` : `char_${id}`;
}

/** Floor/wall tileset in a district's colors. Frames: 0 concrete, 1 wall, 2 road, 3 sidewalk, 4 wood. */
export function makeTileset(scene: Phaser.Scene, district: string): string {
  const key = 'tiles_' + district.replace(/\W/g, '');
  if (scene.textures.exists(key)) return key;
  const d = DISTRICTS[district] ?? DISTRICTS['Brick Row'];
  const [c, ctx] = canvas(TILE * 9, TILE);
  // 0 concrete yard
  rect(ctx, '#74747c', 0, 0, TILE, TILE);
  speckle(ctx, 0, 0, TILE, TILE, '#74747c', 6, 14);
  rect(ctx, '#5e5e66', 0, 31, 32, 1);
  rect(ctx, '#5e5e66', 31, 0, 1, 32);
  rect(ctx, '#86868e', 0, 0, 32, 1);
  rect(ctx, '#5e5e66', 9, 12, 5, 1);
  rect(ctx, '#5e5e66', 13, 13, 4, 1);
  // 1 wall (brick) with a lit top cap and a dark base
  const ox = TILE;
  rect(ctx, d.trim, ox, 0, TILE, TILE);
  for (let r = 0; r < 4; r++) {
    for (let b = -1; b < 3; b++) {
      const bx = ox + b * 12 + (r % 2 ? 6 : 0);
      const x0 = Math.max(ox, bx + 1);
      const w = Math.min(bx + 12, ox + TILE) - x0;
      if (w <= 0) continue;
      const col = shade(d.wall, (Math.random() - 0.5) * 26);
      rect(ctx, col, x0, r * 8 + 1, w, 6);
      rect(ctx, shade(d.wall, 30), x0, r * 8 + 1, w, 1);
    }
  }
  rect(ctx, shade(d.wall, 55), ox, 0, TILE, 2);
  rect(ctx, '#1c1622', ox, 31, TILE, 1);
  // 2 road
  rect(ctx, '#45454f', TILE * 2, 0, TILE, TILE);
  speckle(ctx, TILE * 2, 0, TILE, TILE, '#45454f', 5, 14);
  // 3 sidewalk slabs
  rect(ctx, '#a8a296', TILE * 3, 0, TILE, TILE);
  
  rect(ctx, '#857f74', TILE * 3, 15, TILE, 1);
  rect(ctx, '#857f74', TILE * 3 + 15, 0, 1, TILE);
  rect(ctx, '#c2bcb0', TILE * 3, 0, TILE, 1);
  rect(ctx, '#c2bcb0', TILE * 3, 16, TILE, 1);
  // 4 wood planks
  for (let pl = 0; pl < 4; pl++) {
    const col = shade('#9a6438', (Math.random() - 0.5) * 22);
    rect(ctx, col, TILE * 4, pl * 8, TILE, 8);
    rect(ctx, shade(col, 25), TILE * 4, pl * 8, TILE, 1);
    rect(ctx, '#4a2a18', TILE * 4, pl * 8 + 7, TILE, 1);
    rect(ctx, '#4a2a18', TILE * 4 + ((pl * 13 + 5) % 28), pl * 8, 1, 7);
    rect(ctx, '#6a4024', TILE * 4 + ((pl * 7 + 3) % 30), pl * 8 + 3, 2, 1);
  }
  // 5 water (lake)
  rect(ctx, '#2a5a8a', TILE * 5, 0, TILE, TILE);
  for (let i = 0; i < 6; i++) rect(ctx, '#5a8ac0', TILE * 5 + ((i * 11) % 26), 4 + i * 5, 6, 1);
  rect(ctx, '#1e4670', TILE * 5, 0, TILE, 2);
  // 6 carpet (casino / club)
  rect(ctx, '#8a1e2e', TILE * 6, 0, TILE, TILE);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) rect(ctx, '#a8303e', TILE * 6 + i * 8 + 3, j * 8 + 3, 2, 2);
  rect(ctx, '#d8a040', TILE * 6 + 15, 15, 2, 2);
  // 7 checker tile floor
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) rect(ctx, (i + j) % 2 ? '#2a2a34' : '#e4dccc', TILE * 7 + i * 8, j * 8, 8, 8);
  // 8 grass: the fields outside town
  rect(ctx, '#4a6a34', TILE * 8, 0, TILE, TILE);
  for (let i = 0; i < 22; i++) rect(ctx, i % 3 ? '#5a7c3e' : '#3c5a2a', TILE * 8 + ((i * 13) % 30), (i * 7) % 30, 1, 2);
  rect(ctx, '#c8c070', TILE * 8 + 22, 9, 1, 1); rect(ctx, '#e8e0d0', TILE * 8 + 7, 24, 1, 1);
  const tex = scene.textures.addCanvas(key, c)!;
  for (let i = 0; i < 9; i++) tex.add(i, 0, i * TILE, 0, TILE, TILE);
  return key;
}

export function makeVehicle(scene: Phaser.Scene, key: string, w: number, h: number, color: string, label?: string): void {
  if (scene.textures.exists(key)) return;
  if (useSheetVehicles) { makeSpriteVehicle(scene, key, w, h, `${key} ${label ?? ''}`); return; }
  const [c, ctx] = canvas(w + 4, h + 4);
  const vertical = h > w;
  ctx.translate(2, 2);
  // wheels
  if (vertical) {
    for (const y of [5, h - 13]) { rect(ctx, '#1c1622', -1, y, 4, 8); rect(ctx, '#1c1622', w - 3, y, 4, 8); }
  } else {
    for (const x of [5, w - 13]) { rect(ctx, '#1c1622', x, -1, 8, 4); rect(ctx, '#1c1622', x, h - 3, 8, 4); }
  }
  // body
  rect(ctx, color, 2, 1, w - 4, h - 2);
  rect(ctx, color, 1, 2, w - 2, h - 4);
  rect(ctx, shade(color, 40), 3, 2, vertical ? w - 6 : w - 6, 2);
  rect(ctx, shade(color, -35), 2, h - 4, w - 4, 2);
  if (vertical) {
    rect(ctx, '#9cc8f0', 4, Math.floor(h * 0.24), w - 8, 6);
    rect(ctx, '#ffffff', 5, Math.floor(h * 0.24), 2, 2);
    rect(ctx, shade(color, -20), 4, Math.floor(h * 0.24) + 7, w - 8, Math.floor(h * 0.34));
    rect(ctx, '#9cc8f0', 4, Math.floor(h * 0.24) + 8 + Math.floor(h * 0.34), w - 8, 4);
    rect(ctx, '#ffe890', 3, 1, 4, 2);
    rect(ctx, '#ffe890', w - 7, 1, 4, 2);
    rect(ctx, '#e04030', 3, h - 3, 3, 2);
    rect(ctx, '#e04030', w - 6, h - 3, 3, 2);
  } else {
    rect(ctx, '#9cc8f0', Math.floor(w * 0.64), 4, 6, h - 8);
    rect(ctx, '#ffffff', Math.floor(w * 0.64), 5, 2, 2);
    rect(ctx, shade(color, -20), Math.floor(w * 0.26), 4, Math.floor(w * 0.37), h - 8);
    rect(ctx, '#9cc8f0', Math.floor(w * 0.2), 4, 4, h - 8);
    rect(ctx, '#ffe890', w - 3, 3, 2, 4);
    rect(ctx, '#ffe890', w - 3, h - 7, 2, 4);
    rect(ctx, '#e04030', 1, 3, 2, 3);
    rect(ctx, '#e04030', 1, h - 6, 2, 3);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  outline(ctx, 0, 0, w + 4, h + 4);
  if (label) {
    ctx.fillStyle = '#f4ecdc';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, (w + 4) / 2, (h + 4) / 2 + 3);
  }
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(4, 5, w, h);
  ctx.globalCompositeOperation = 'source-over';
  scene.textures.addCanvas(key, c);
}

/** Furniture & props, sized in pixels. Drawn once per key. */
const PROP_DRAW: Record<string, [number, number, (x: Ctx) => void]> = {
  table: [40, 26, (x) => { rect(x, '#7a4a28', 0, 4, 40, 18); rect(x, '#a86a3a', 0, 0, 40, 16); rect(x, '#f0e8d8', 2, 1, 36, 12); rect(x, '#c8b8a0', 2, 12, 36, 1); rect(x, '#5a3018', 3, 20, 3, 6); rect(x, '#5a3018', 34, 20, 3, 6); rect(x, '#e04050', 17, 4, 5, 4); }],
  bar: [96, 24, (x) => { rect(x, '#5a3018', 0, 6, 96, 18); rect(x, '#9a5a30', 0, 0, 96, 8); rect(x, '#c88a50', 0, 0, 96, 2); for (let i = 0; i < 6; i++) { rect(x, '#3a8a5a', 6 + i * 15, 1, 3, 5); rect(x, '#d8c070', 11 + i * 15, 2, 2, 4); } }],
  desk: [44, 28, (x) => { rect(x, '#5a3018', 0, 8, 44, 20); rect(x, '#8a5430', 0, 0, 44, 12); rect(x, '#e8e0d0', 6, 2, 10, 7); rect(x, '#2a2a30', 26, 2, 12, 6); rect(x, '#c0a040', 30, 0, 4, 2); rect(x, '#3a2010', 18, 16, 8, 2); }],
  safe: [26, 30, (x) => { rect(x, '#3a3e48', 0, 0, 26, 30); rect(x, '#5a606c', 2, 2, 22, 26); rect(x, '#c8a040', 11, 11, 6, 6); rect(x, '#2a2a30', 13, 13, 2, 2); rect(x, '#8a909c', 2, 2, 22, 1); }],
  piano: [48, 30, (x) => { rect(x, '#1c1622', 0, 0, 48, 30); rect(x, '#3a2e40', 2, 2, 44, 12); rect(x, '#f4f0e8', 2, 16, 44, 8); for (let i = 0; i < 11; i++) rect(x, '#1c1622', 4 + i * 4, 16, 2, 5); }],
  chess: [30, 22, (x) => { rect(x, '#6a4024', 0, 4, 30, 18); for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) rect(x, (i + j) % 2 ? '#3a2418' : '#f0e0c0', 3 + i * 4, 6 + j * 3, 4, 3); rect(x, '#f4f0e8', 6, 0, 3, 6); rect(x, '#1c1622', 20, 1, 3, 5); }],
  cards: [40, 26, (x) => { rect(x, '#5a3018', 0, 4, 40, 22); rect(x, '#2a7a4a', 0, 0, 40, 18); rect(x, '#f4f0e8', 8, 5, 5, 7); rect(x, '#f4f0e8', 15, 6, 5, 7); rect(x, '#e04050', 16, 8, 2, 2); rect(x, '#c8a040', 28, 8, 6, 3); rect(x, '#c8a040', 29, 5, 4, 3); }],
  roulette: [48, 30, (x) => { rect(x, '#5a3018', 0, 6, 48, 24); rect(x, '#2a7a4a', 0, 0, 48, 22); for (let i = 0; i < 8; i++) rect(x, i % 2 ? '#e04050' : '#1c1622', 4 + i * 5, 4, 4, 4); rect(x, '#c8a040', 32, 10, 12, 10); rect(x, '#8a2a20', 35, 13, 6, 4); }],
  phone: [14, 18, (x) => { rect(x, '#1c1622', 0, 4, 14, 14); rect(x, '#3a3a44', 1, 5, 12, 12); rect(x, '#1c1622', 1, 0, 12, 4); rect(x, '#e8e0d0', 4, 9, 6, 5); }],
  bench: [64, 18, (x) => { rect(x, '#6a4024', 0, 0, 64, 6); rect(x, '#8a5430', 0, 7, 64, 5); rect(x, '#3a2418', 4, 12, 4, 6); rect(x, '#3a2418', 56, 12, 4, 6); }],
  bed: [36, 56, (x) => { rect(x, '#6a4024', 0, 0, 36, 56); rect(x, '#e8e0d8', 3, 3, 30, 12); rect(x, '#6a8ac8', 3, 16, 30, 38); rect(x, '#8aa8e0', 3, 16, 30, 3); }],
  corkboard: [56, 36, (x) => { rect(x, '#6a4024', 0, 0, 56, 36); rect(x, '#c89858', 3, 3, 50, 30); rect(x, '#f4f0e8', 7, 6, 10, 8); rect(x, '#f4f0e8', 34, 8, 12, 9); rect(x, '#f4f0e8', 20, 20, 10, 9); rect(x, '#e04050', 11, 6, 2, 2); rect(x, '#e04050', 39, 8, 2, 2); rect(x, '#e04050', 24, 20, 2, 2); }],
  barrel: [20, 26, (x) => { rect(x, '#7a4a28', 0, 2, 20, 24); rect(x, '#a86a3a', 2, 0, 16, 26); rect(x, '#3a3a44', 0, 6, 20, 2); rect(x, '#3a3a44', 0, 18, 20, 2); }],
  plant: [18, 26, (x) => { rect(x, '#a8603c', 4, 16, 10, 10); rect(x, '#3a8a3a', 2, 4, 14, 12); rect(x, '#5aaa4a', 5, 0, 8, 8); }],
  poster: [24, 30, (x) => { rect(x, '#e8d8b0', 0, 0, 24, 30); rect(x, '#2a4ab0', 2, 2, 20, 10); rect(x, '#e04050', 2, 13, 20, 3); rect(x, '#1c1622', 4, 19, 16, 2); rect(x, '#1c1622', 4, 23, 12, 2); }],
  clue: [14, 12, (x) => { rect(x, '#f4f0e8', 0, 0, 14, 12); rect(x, '#9a9080', 2, 3, 10, 1); rect(x, '#9a9080', 2, 6, 8, 1); rect(x, '#e04050', 6, 0, 2, 2); }],
  ledger: [18, 14, (x) => { rect(x, '#2a4a2a', 0, 0, 18, 14); rect(x, '#f4f0e8', 2, 2, 14, 10); rect(x, '#c8a040', 8, 0, 2, 14); }],
  record: [16, 16, (x) => { rect(x, '#1c1622', 0, 0, 16, 16); rect(x, '#e04050', 6, 6, 4, 4); rect(x, '#3a3a44', 2, 2, 12, 1); }],
  lockers: [64, 30, (x) => { for (let i = 0; i < 4; i++) { rect(x, '#5a7a6a', i * 16, 0, 15, 30); rect(x, '#7a9a8a', i * 16 + 2, 2, 11, 1); rect(x, '#2a3a32', i * 16 + 11, 14, 2, 4); } }],
  crane: [40, 40, (x) => { rect(x, '#e0a030', 16, 0, 8, 40); rect(x, '#e0a030', 0, 4, 40, 6); for (let i = 0; i < 5; i++) rect(x, '#1c1622', 18, 12 + i * 6, 4, 2); rect(x, '#3a3a44', 2, 10, 2, 18); rect(x, '#3a3a44', 0, 26, 6, 4); }],
  newsstand: [44, 30, (x) => { rect(x, '#2a5a3a', 0, 0, 44, 30); rect(x, '#3a7a4a', 0, 0, 44, 6); for (let i = 0; i < 4; i++) { rect(x, '#f4f0e8', 4 + i * 10, 10, 8, 10); rect(x, '#1c1622', 5 + i * 10, 12, 6, 2); } }],
  // a galvanised washtub on legs, suds on top, a washboard leaning in it
  washtub: [26, 20, (x) => { rect(x, '#8a949c', 1, 4, 24, 12); rect(x, '#b8c2ca', 1, 4, 24, 2); rect(x, '#e8eef4', 3, 2, 20, 4); rect(x, '#ffffff', 6, 1, 6, 2); rect(x, '#ffffff', 15, 2, 5, 2);
    rect(x, '#5a646c', 3, 16, 2, 4); rect(x, '#5a646c', 21, 16, 2, 4); rect(x, '#b08a5a', 17, 0, 5, 10); for (let i = 1; i < 9; i += 2) rect(x, '#8a6a40', 17, i, 5, 1); }],
  // a line of washing: sheets, a shirt, a towel, pegged on a rope between two posts
  linen: [44, 26, (x) => { rect(x, '#4a3a2a', 0, 0, 2, 26); rect(x, '#4a3a2a', 42, 0, 2, 26); rect(x, '#d8d0c0', 2, 2, 40, 1);
    rect(x, '#f4f0e8', 4, 3, 12, 16); rect(x, '#dcd6c8', 4, 17, 12, 2); rect(x, '#8ab0d8', 18, 3, 10, 9); rect(x, '#8ab0d8', 16, 3, 3, 4); rect(x, '#8ab0d8', 27, 3, 3, 4);
    rect(x, '#d86a5a', 31, 3, 9, 12); rect(x, '#f4f0e8', 31, 6, 9, 1); rect(x, '#f4f0e8', 31, 10, 9, 1); }],
  pump: [18, 30, (x) => { rect(x, '#e04050', 0, 4, 18, 26); rect(x, '#f4f0e8', 3, 8, 12, 8); rect(x, '#f0c040', 3, 0, 12, 5); rect(x, '#1c1622', 14, 18, 4, 2); }],
};

export function makeProp(scene: Phaser.Scene, key: string): string {
  const tk = 'prop_' + key;
  if (scene.textures.exists(tk)) return tk;
  const def = PROP_DRAW[key];
  if (!def) throw new Error(`Unknown prop ${key}`);
  const [w, h, draw] = def;
  const [c, ctx] = canvas(w + 2, h + 2);
  ctx.translate(1, 1);
  draw(ctx);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  outline(ctx, 0, 0, w + 2, h + 2);
  scene.textures.addCanvas(tk, c);
  return tk;
}

function radial(scene: Phaser.Scene, key: string, size: number, stops: [number, string][]): void {
  const [c, ctx] = canvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  scene.textures.addCanvas(key, c);
}

export function makeCommonTextures(scene: Phaser.Scene): void {
  const simple = (key: string, w: number, h: number, draw: (ctx: Ctx) => void, lined = false): void => {
    const [c, ctx] = canvas(w + (lined ? 2 : 0), h + (lined ? 2 : 0));
    if (lined) ctx.translate(1, 1);
    draw(ctx);
    if (lined) { ctx.setTransform(1, 0, 0, 1, 0, 0); outline(ctx, 0, 0, w + 2, h + 2); }
    scene.textures.addCanvas(key, c);
  };
  simple('px', 1, 1, (x) => rect(x, '#ffffff', 0, 0, 1, 1));
  simple('splash', 7, 3, (x) => { rect(x, '#dfe8f4', 1, 0, 5, 1); rect(x, '#dfe8f4', 0, 1, 1, 1); rect(x, '#dfe8f4', 6, 1, 1, 1); rect(x, '#dfe8f4', 1, 2, 5, 1); });
  simple('bullet', 5, 2, (x) => { rect(x, '#fff2b0', 0, 0, 5, 2); rect(x, '#ffffff', 3, 0, 2, 2); });
  simple('gun', 12, 3, (x) => { rect(x, '#1a1a1c', 0, 0, 12, 3); rect(x, '#4a3a2a', 0, 1, 4, 2); });
  simple('gun_long', 18, 3, (x) => { rect(x, '#1a1a1c', 0, 0, 18, 3); rect(x, '#5a3a22', 0, 0, 7, 3); });
  simple('crate', 26, 30, (x) => {
    rect(x, '#5a3a1e', 0, 22, 26, 8);
    rect(x, '#c08a4a', 0, 0, 26, 24);
    rect(x, '#d8a464', 1, 1, 24, 2);
    rect(x, '#7a4a24', 0, 11, 26, 2);
    rect(x, '#7a4a24', 0, 0, 2, 24);
    rect(x, '#7a4a24', 24, 0, 2, 24);
    for (let i = 0; i < 9; i++) { rect(x, '#7a4a24', 3 + i * 2, 2 + i, 2, 1); rect(x, '#7a4a24', 3 + i * 2, 21 - i, 2, 1); }
    rect(x, '#8a5a2e', 2, 24, 22, 6);
  }, true);
  simple('crate_broken', 26, 12, (x) => { rect(x, '#5a4028', 0, 6, 9, 3); rect(x, '#7a5a3a', 10, 3, 7, 4); rect(x, '#5a4028', 17, 8, 8, 2); });
  simple('medkit', 14, 11, (x) => { rect(x, '#f4f0e8', 0, 0, 14, 11); rect(x, '#e02828', 6, 2, 2, 7); rect(x, '#e02828', 3, 4, 8, 2); rect(x, '#c8c0b0', 0, 9, 14, 2); }, true);
  simple('ammo', 12, 10, (x) => { rect(x, '#6a7a3a', 0, 0, 12, 10); rect(x, '#c9a050', 2, 2, 2, 5); rect(x, '#c9a050', 5, 2, 2, 5); rect(x, '#c9a050', 8, 2, 2, 5); }, true);
  simple('radio', 20, 16, (x) => { rect(x, '#5a3a22', 0, 0, 20, 16); rect(x, '#c9a050', 2, 2, 10, 12); rect(x, '#2a1c12', 14, 3, 4, 4); rect(x, '#2a1c12', 14, 9, 4, 4); }, true);
  simple('alarmbox', 16, 18, (x) => { rect(x, '#3a3a3c', 0, 0, 16, 18); rect(x, '#b03a2e', 3, 3, 10, 6); rect(x, '#c9a050', 2, 12, 12, 2); }, true);
  simple('bags', 18, 14, (x) => { rect(x, '#b8a46a', 0, 2, 8, 12); rect(x, '#d0bc7a', 9, 0, 9, 14); rect(x, '#3a8a3a', 11, 5, 5, 3); rect(x, '#f4ecdc', 12, 6, 3, 1); }, true);
  // a hanging lamp seen from above: an enamel shade with the bulb glowing under its rim
  simple('lamp', 12, 12, (x) => {
    rect(x, '#1a1612', 3, 0, 6, 1); rect(x, '#1a1612', 1, 1, 10, 1); rect(x, '#1a1612', 0, 2, 12, 8); rect(x, '#1a1612', 1, 10, 10, 1); rect(x, '#1a1612', 3, 11, 6, 1);
    rect(x, '#2e4a3a', 2, 2, 8, 7); rect(x, '#3e6650', 3, 2, 5, 2); // green enamel, lit on top
    rect(x, '#fff2c0', 4, 5, 4, 3); rect(x, '#ffffff', 5, 6, 2, 1); // the bulb
    rect(x, '#ffd890', 2, 9, 8, 1);
  });
  // a cast-iron street lamp: a lantern on a fluted post, a collar halfway up, a heavy base
  simple('streetlamp', 14, 48, (x) => {
    const iron = '#22202a'; const hi = '#4a4856';
    rect(x, iron, 6, 0, 2, 2); rect(x, iron, 3, 2, 8, 2); rect(x, hi, 4, 2, 4, 1);        // finial and cap
    rect(x, iron, 2, 4, 10, 10); rect(x, '#f4d888', 3, 5, 8, 8); rect(x, '#fff6d0', 4, 6, 6, 5);
    rect(x, iron, 6, 5, 2, 8); rect(x, iron, 3, 9, 8, 1);                                // the glass in its frame
    rect(x, iron, 4, 14, 6, 2); rect(x, iron, 5, 16, 4, 1);                              // under the lantern
    rect(x, iron, 6, 17, 2, 23); rect(x, hi, 6, 17, 1, 23);                              // the post
    rect(x, iron, 5, 26, 4, 2); rect(x, hi, 5, 26, 1, 1);                                // collar
    rect(x, iron, 4, 40, 6, 3); rect(x, iron, 3, 43, 8, 5); rect(x, hi, 3, 43, 8, 1); rect(x, hi, 4, 40, 1, 3);
  }, true);
  // the lit glass alone, drawn over the darkness so a lamp reads as lit at night
  simple('streetlamp_glass', 8, 8, (x) => { rect(x, '#ffe8a0', 0, 0, 8, 8); rect(x, '#fff8e0', 1, 1, 6, 5); rect(x, '#5a4a30', 3, 0, 2, 8); rect(x, '#5a4a30', 0, 4, 8, 1); });
  // A full-height door (taller than a person) in a stone frame; the bottom 32px sit on its tile.
  simple('door', 32, 52, (x) => {
    rect(x, '#1c1418', 0, 0, 32, 52); // outline
    rect(x, '#6a6068', 1, 1, 30, 51); // stone frame
    rect(x, '#8a8088', 1, 1, 30, 2);
    rect(x, '#1c1418', 3, 4, 26, 48); // opening
    rect(x, '#e8d48a', 4, 5, 24, 7); // lit transom window
    rect(x, '#f8ecc0', 5, 6, 6, 2);
    rect(x, '#1c1418', 15, 5, 2, 7); // transom bar
    rect(x, '#7a4a2a', 4, 13, 24, 39); // the door
    rect(x, '#9a6238', 5, 14, 22, 1);
    rect(x, '#5e3820', 7, 17, 18, 13); // upper panel
    rect(x, '#8a5430', 8, 18, 16, 11);
    rect(x, '#5e3820', 7, 34, 18, 14); // lower panel
    rect(x, '#8a5430', 8, 35, 16, 12);
    rect(x, '#3a2218', 4, 13, 1, 39); // hinge side shadow
    rect(x, '#f0c040', 23, 31, 3, 3); // knob
    rect(x, '#fff0a0', 23, 31, 1, 1);
  });
  // an open doorway: the stone frame stays, the opening is dark
  simple('door_open', 32, 52, (x) => {
    rect(x, '#1c1418', 0, 0, 32, 52);
    rect(x, '#6a6068', 1, 1, 30, 51);
    rect(x, '#8a8088', 1, 1, 30, 2);
    rect(x, '#140e10', 3, 4, 26, 48);
    rect(x, '#e8d48a', 4, 5, 24, 7);
    rect(x, '#1c1418', 15, 5, 2, 7);
    rect(x, '#2a1e1a', 3, 13, 3, 39); // the door swung back against the frame
  });
  simple('blood', 10, 6, (x) => { rect(x, '#5a0e0e', 2, 1, 6, 4); rect(x, '#7a1414', 0, 2, 3, 2); rect(x, '#7a1414', 7, 0, 3, 2); });
  simple('flag', 8, 10, (x) => { rect(x, '#8a8a8a', 0, 0, 1, 10); rect(x, '#f0f0f0', 1, 0, 7, 5); });
  simple('snow', 2, 2, (x) => { rect(x, '#ffffff', 0, 0, 2, 2); });
  simple('molotov', 6, 10, (x) => { rect(x, '#3a7a4a', 1, 3, 4, 7); rect(x, '#5a9a6a', 1, 3, 1, 6); rect(x, '#e8e0d0', 2, 0, 2, 3); rect(x, '#ffa030', 2, 0, 2, 1); }, true);
  simple('rain', 1, 7, (x) => { rect(x, 'rgba(170,190,220,0.55)', 0, 0, 1, 7); });
  simple('cross', 11, 11, (x) => { rect(x, '#ffffff', 5, 0, 1, 4); rect(x, '#ffffff', 5, 7, 1, 4); rect(x, '#ffffff', 0, 5, 4, 1); rect(x, '#ffffff', 7, 5, 4, 1); });
  radial(scene, 'light', 256, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.7)'], [1, 'rgba(255,255,255,0)']]);
  radial(scene, 'flash', 32, [[0, 'rgba(255,240,180,1)'], [1, 'rgba(255,200,100,0)']]);
  radial(scene, 'fog', 128, [[0, 'rgba(200,205,215,0.5)'], [1, 'rgba(200,205,215,0)']]);
  // Flashlight cone: points right, apex at left middle.
  const [cc, cx] = canvas(160, 120);
  const g = cx.createRadialGradient(0, 60, 0, 0, 60, 160);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = g;
  cx.beginPath();
  cx.moveTo(0, 60);
  cx.lineTo(160, 0);
  cx.lineTo(160, 120);
  cx.closePath();
  cx.fill();
  scene.textures.addCanvas('cone', cc);
}
