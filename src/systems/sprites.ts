import Phaser from 'phaser';
import { SPRITES, type PixelSprite } from './spriteData';

/** Pixel art from the sheets: characters, weapons, pickups and vehicles. */

const FW = 48;
const FH = 48;
const LEG_ROWS = 3;
const OUTLINE = '#100d13';

export function hasSprite(name: string): boolean {
  return name in SPRITES;
}

function paint(ctx: CanvasRenderingContext2D, s: PixelSprite, ox: number, oy: number, px: number, rows = s.rows): void {
  const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '.') continue;
      const col = s.pal[CH.indexOf(ch)] ?? s.pal[0];
      ctx.fillStyle = col;
      ctx.fillRect(ox + i * px, oy + j * px, px, px);
    }
  });
}

/** Frame 0 stands still; frames 1 and 2 lift the left or the right foot by one pixel. */
function stepRows(rows: string[], frame: number): string[] {
  if (frame === 0) return rows;
  const g = rows.map((r) => r.split(''));
  const w = g[0].length;
  const mid = Math.floor(w / 2);
  const start = g.length - LEG_ROWS;
  const [from, to] = frame === 1 ? [0, mid] : [mid, w];
  for (let j = start; j < g.length; j++) for (let i = from; i < to; i++) g[j - 1][i] = g[j][i];
  for (let i = from; i < to; i++) g[g.length - 1][i] = '.';
  return g.map((r) => r.join(''));
}

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255);
}

/**
 * Profile view facing right (flipped in game for left): the far eye disappears into the face and
 * the near eye sits close to the front of the head. Eyes are found as dark pixels with face
 * pixels of one color on both sides.
 */
function sideRows(s: PixelSprite, rows: string[]): string[] {
  const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';
  const col = (ch: string): string => s.pal[CH.indexOf(ch)] ?? '#000000';
  const g = rows.map((r) => r.split(''));
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j];
    const eyes: number[] = [];
    for (let i = 1; i < row.length - 1; i++) {
      const c = row[i];
      const l = row[i - 1];
      if (c === '.' || l === '.' || l !== row[i + 1] || l === c) continue;
      // an eye is a very dark pixel clearly darker than the face around it (works for every skin tone)
      if (lum(col(c)) > 45 || lum(col(l)) - lum(col(c)) < 40) continue;
      eyes.push(i);
    }
    if (eyes.length < 2) continue;
    const skin = row[eyes[0] - 1];
    for (const e of eyes) g[j][e] = skin;
    // the near eye goes two pixels in from the front edge of the face
    let edge = eyes[eyes.length - 1];
    while (edge + 1 < row.length && row[edge + 1] === skin) edge++;
    g[j][Math.max(eyes[eyes.length - 1], edge - 1)] = row[eyes[0]];
  }
  return g.map((r) => r.join(''));
}

/**
 * Side-on body facing right, built from the front sprite: the head keeps its shape (with the profile
 * eye from sideRows), the torso narrows with the shirt and tie at the front edge, one arm hangs in the
 * middle and swings, and the legs scissor. `pose`: 0 legs together, 1 stride, 2 stride with the arm
 * swung the other way. Falls back to the plain profile head when the sprite has no readable face.
 */
/** Where the shoulder of the last film-rig pose sits, in sprite pixels (set by profileRows). */
let filmShoulder: [number, number] | null = null;

function profileRows(s: PixelSprite, rows: string[], pose: number, brass?: [string, string], noArm = false, farPunch = false): string[] {
  const side = sideRows(s, rows);
  const H = rows.length;
  const W = rows[0].length;
  const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';
  const col = (c: string): string => s.pal[CH.indexOf(c)] ?? '#000000';
  // eye rows and skin, found the same way sideRows does
  let lastEye = -1;
  let skin = '';
  rows.forEach((row, j) => {
    for (let i = 1; i < row.length - 1; i++) {
      const c = row[i];
      const l = row[i - 1];
      if (c === '.' || l === '.' || l !== row[i + 1] || l === c) continue;
      if (lum(col(c)) > 45 || lum(col(l)) - lum(col(c)) < 40) continue;
      lastEye = j;
      skin = l;
    }
  });
  if (lastEye < 0 || H < 14) return stepRows(side, pose);
  const outline = rows[H - 1].split('').find((c) => c !== '.') ?? 'a';
  const dom = (row: string): string => {
    const n: Record<string, number> = {};
    for (const c of row) if (c !== '.' && c !== outline) n[c] = (n[c] ?? 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? outline;
  };
  const coat = dom(rows.slice(H - 9, H - 4).join(''));
  let torsoStart = lastEye + 1;
  while (torsoStart < H - 4 && (dom(rows[torsoStart]) === skin || dom(rows[torsoStart]) !== coat && torsoStart < lastEye + 3)) torsoStart++;
  const torsoEnd = H - 4;
  const legRows = 3;
  const out = side.map((r) => r.split(''));
  const hc = Math.floor((W - 1) / 2);
  let armX = hc;
  let frontX = hc + 3;
  let backX = hc - 3;
  // One width for the whole torso, from its narrowest row: rows where the art's arms hang out are wider,
  // and a profile shouldn't bulge with an arm that isn't there.
  const innerOf = (row: string): string => {
    const a = row.search(/[^.]/);
    const b = row.length - 1 - [...row].reverse().join('').search(/[^.]/);
    return row.slice(a + 1, b);
  };
  let torsoW = 99;
  for (let j = torsoStart; j <= torsoEnd; j++) torsoW = Math.min(torsoW, Math.max(4, Math.round(innerOf(rows[j]).length * 0.62)));
  for (let j = torsoStart; j <= torsoEnd; j++) {
    const inner = innerOf(rows[j]);
    const n = inner.length;
    const w = torsoW;
    const c0 = Math.max(0, Math.min(n - w, Math.floor(n / 2) + 2 - w));
    // the art's own arms hang at the edges: in profile only the drawn near arm shows, so paint over
    // any of the original arm's hand or seam that ends up in the strip
    const seg = inner.slice(c0, c0 + w).split('').map((ch, i) => (ch === skin && j > torsoStart) || (ch === outline && i > 0 && i < w - 1) ? coat : ch).join('');
    const start = hc - Math.floor(w / 2);
    for (let i = 0; i < W; i++) out[j][i] = '.';
    out[j][start] = outline;
    for (let i = 0; i < w; i++) out[j][start + 1 + i] = seg[i];
    if (start + w + 1 < W) out[j][start + w + 1] = outline;
    armX = start + Math.floor(w / 2) - 1;
    if (j === torsoStart + 2) { frontX = start + w + 1; backX = start; }
  }
  const ay = Math.min(torsoEnd - 1, torsoStart + 2);
  const set = (x: number, y: number, c: string): void => { if (x >= 0 && x < W && y >= 0 && y < H) out[y][x] = c; };
  // A fist: a skin-colored box with an outline. Brass knuckles cover its front face, with a glint on top.
  const fist = (x0: number, y0: number, size: number, frontRight: boolean): void => {
    for (let dx = -1; dx <= size; dx++) for (let dy = -1; dy <= size; dy++) {
      const inside = dx >= 0 && dx < size && dy >= 0 && dy < size;
      if (!inside && (dx === -1 || dx === size) && (dy === -1 || dy === size)) continue; // rounded corners
      set(x0 + dx, y0 + dy, inside ? skin : outline);
    }
    if (brass) {
      const fx = frontRight ? x0 + size - 1 : x0;
      for (let dy = 0; dy < size; dy++) set(fx, y0 + dy, brass[0]);
      set(fx, y0, brass[1]);
    }
  };
  const arm = (x0: number, x1: number, y: number, thick: boolean): void => {
    for (let x = x0; x <= x1; x++) {
      set(x, y - 1, outline); set(x, y, coat);
      if (thick) { set(x, y + 1, coat); set(x, y + 2, outline); } else set(x, y + 1, outline);
    }
  };
  if (farPunch && pose >= 3 && pose <= 5) {
    // the other hand: the far arm, a shade darker, comes from behind the chest; the near arm hangs
    const dk = '#' + [1, 3, 5].map((k) => Math.round(parseInt(col(coat).slice(k, k + 2), 16) * 0.72).toString(16).padStart(2, '0')).join('');
    if (!s.pal.includes(dk)) s.pal.push(dk);
    const farCoat = CH[s.pal.indexOf(dk)];
    const farArm = (x0: number, x1: number, y: number): void => { for (let x = x0; x <= x1; x++) { set(x, y - 1, outline); set(x, y, farCoat); set(x, y + 1, outline); } };
    if (pose === 3) fist(frontX - 1, ay - 3, 2, true);
    else if (pose === 4) { farArm(frontX - 1, frontX + 1, ay - 1); fist(frontX + 2, ay - 2, 2, true); }
    else { farArm(frontX - 1, frontX + 3, ay - 1); fist(frontX + 4, ay - 2, 2, true); }
    for (let j = torsoStart + 1; j < torsoEnd; j++) set(armX, j, outline);
    set(armX, torsoEnd, skin);
  } else if (pose === 3) {
    // wind-up: elbow bent, fist cocked just behind the shoulder
    arm(backX - 1, armX, ay, false);
    fist(backX - 3, ay - 2, 2, false);
  } else if (pose === 4) {
    // half-way out
    arm(armX, frontX + 1, ay, false);
    fist(frontX + 2, ay - 1, 2, true);
  } else if (pose === 5) {
    // full extension: a straight, thick arm and a big fist
    arm(armX, frontX + 2, ay, false);
    fist(frontX + 3, ay - 1, 2, true);
  } else if (pose >= 6 || noArm) {
    // film rig and gun in hand: the near arm is left off and drawn as a separate piece that turns at the shoulder
    filmShoulder = [armX, ay];
  } else {
    // the near arm: a dark sleeve seam down the middle of the torso with a hand at the bottom
    // the arm swings against the near leg: back when it steps forward, forward when it's behind
    const swing = pose === 1 ? -1 : pose === 2 ? 1 : 0;
    const span = Math.max(1, torsoEnd - torsoStart - 2);
    for (let j = torsoStart + 1; j < torsoEnd; j++) set(armX + Math.round(swing * 2 * (j - torsoStart - 1) / span), j, outline);
    set(armX + swing * 2, torsoEnd, skin);
  }
  // legs: rebuilt in profile from the trouser and shoe colors
  const leg = dom(rows[H - 3]) || coat;
  const shoe = dom(rows[H - 1]) === outline ? outline : dom(rows[H - 1]);
  for (let j = H - legRows; j < H; j++) for (let i = 0; i < W; i++) out[j][i] = '.';
  const drawLeg = (x: number): void => {
    for (let j = H - legRows; j < H - 1; j++) {
      out[j][x - 1] = outline;
      out[j][x] = leg;
      out[j][x + 1] = leg;
      out[j][x + 2] = outline;
    }
    out[H - 1][x - 1] = outline;
    for (let i = x; i <= x + 2; i++) out[H - 1][i] = shoe;
    out[H - 1][x + 3] = outline;
  };
  /** A striding leg: from the hip at x, slanting by `slope` pixels a row toward the foot. */
  const strideLeg = (x: number, slope: number, c: string): void => {
    for (let r = 0; r < legRows; r++) {
      const j = H - legRows + r;
      const xx = x + Math.round(slope * r);
      if (j < H - 1) { set(xx - 1, j, outline); set(xx, j, c); set(xx + 1, j, c); set(xx + 2, j, outline); }
      else { set(xx - 1, j, outline); for (let i = xx; i <= xx + 2; i++) set(i, j, shoe); set(xx + 3, j, outline); }
    }
  };
  const darker = (hex: string): string => '#' + [1, 3, 5].map((k) => Math.round(parseInt(hex.slice(k, k + 2), 16) * 0.68).toString(16).padStart(2, '0')).join('');
  const farHex = darker(col(leg));
  if (!s.pal.includes(farHex)) s.pal.push(farHex);
  const far = CH[s.pal.indexOf(farHex)];
  if (pose === 7) {
    // sitting: the upper body drops a row, the thighs run forward along the seat and the shins hang
    for (let j = H - 1; j > 0; j--) if (j <= H - legRows) out[j] = out[j - 1].slice();
    out[0] = out[0].map(() => '.');
    for (let i = 0; i < W; i++) { out[H - 2][i] = '.'; out[H - 1][i] = '.'; }
    for (let i = hc - 2; i <= hc + 4; i++) { out[H - 2][i] = leg; out[H - 1][i] = outline; }
    out[H - 2][hc - 3] = outline;
    out[H - 2][hc + 5] = outline;
    out[H - 1][hc + 3] = shoe; out[H - 1][hc + 4] = shoe; out[H - 1][hc + 5] = outline;
    if (filmShoulder) filmShoulder = [filmShoulder[0], filmShoulder[1] + 1];
    return out.map((r) => r.join(''));
  }
  if (pose === 0 || pose === 3 || pose === 6) { drawLeg(hc - 1); drawLeg(hc); }
  else if (pose === 4) { drawLeg(hc - 2); drawLeg(hc + 1); }
  else if (pose === 5) { drawLeg(hc - 4); drawLeg(hc + 2); } // lunge: feet planted wide
  else if (pose === 1) { strideLeg(hc - 1, -1, far); strideLeg(hc, 1, leg); } // near leg forward
  else { strideLeg(hc - 1, 1, far); strideLeg(hc, -1, leg); } // near leg back
  // Punches move the whole upper body: leaning back to wind up, forward into the hit.
  const lean = pose === 3 ? -1 : pose === 5 ? 1 : 0;
  if (lean) {
    for (let j = 0; j < H - legRows; j++) {
      const r = out[j];
      out[j] = lean > 0 ? ['.', ...r.slice(0, W - 1)] : [...r.slice(1), '.'];
    }
  }
  return out.map((r) => r.join(''));
}

/**
 * Back view (walking away from the camera): the face is covered by hair, anything sticking out of
 * the face (a cigarette) goes, and the shirt, tie and badge on the torso become plain coat.
 * Adds a hair color to the palette when the character has none of their own.
 */
/** The last row with eyes in it (the face's dark dots), or -1. */
function eyeRow(s: PixelSprite): number {
  const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';
  const col = (c: string): string => s.pal[CH.indexOf(c)] ?? '#000000';
  let last = -1;
  s.rows.forEach((row, j) => {
    for (let i = 1; i < row.length - 1; i++) {
      const c = row[i];
      const l = row[i - 1];
      if (c === '.' || l === '.' || l !== row[i + 1] || l === c) continue;
      if (lum(col(c)) > 45 || lum(col(l)) - lum(col(c)) < 40) continue;
      last = j;
    }
  });
  return last;
}

/**
 * The front or back view with the arms taken off: the torso rows are trimmed to the width of the waist,
 * which drops the arms hanging at the sides (they're drawn reaching for the gun instead).
 * Returns the rows and where the two shoulders are (sprite pixels).
 */
function armlessRows(rows: string[], start: number): { rows: string[]; shoulders: [number, number, number] } {
  const H = rows.length;
  const W = rows[0].length;
  const bound = (r: string): [number, number] => [r.search(/[^.]/), r.length - 1 - r.split('').reverse().join('').search(/[^.]/)];
  const waist = H - LEG_ROWS - 1;
  const [a0, b0] = bound(rows[waist]);
  const out = rows.slice();
  const outline = rows[H - 1].split('').find((c) => c !== '.') ?? 'a';
  for (let j = Math.max(1, start); j <= waist; j++) {
    const [a, b] = bound(rows[j]);
    if (a >= a0 && b <= b0) continue;
    const r = rows[j];
    out[j] = '.'.repeat(a0) + outline + r.slice(a0 + 1, b0) + outline + '.'.repeat(W - b0 - 1);
  }
  return { rows: out, shoulders: [a0 + 1, b0 - 1, Math.max(1, start) + 1] };
}

function backSprite(s: PixelSprite): PixelSprite {
  const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';
  const col = (c: string): string => s.pal[CH.indexOf(c)] ?? '#000000';
  const rows = s.rows;
  const H = rows.length;
  let firstEye = -1;
  let lastEye = -1;
  let skin = '';
  rows.forEach((row, j) => {
    for (let i = 1; i < row.length - 1; i++) {
      const c = row[i];
      const l = row[i - 1];
      if (c === '.' || l === '.' || l !== row[i + 1] || l === c) continue;
      if (lum(col(c)) > 45 || lum(col(l)) - lum(col(c)) < 40) continue;
      if (firstEye < 0) firstEye = j;
      lastEye = j;
      skin = l;
    }
  });
  if (firstEye < 0) return s;
  const outline = rows[H - 1].split('').find((c) => c !== '.') ?? 'a';
  const pal = [...s.pal];
  // hair: hair at the temples, or the fringe above the eyes; a hat brim (wider than the face) means
  // the hair is hidden, so use a plain dark brown
  const span = (r: string): number => r.replace(/^\.+|\.+$/g, '').length;
  let hair = '';
  for (let j = Math.max(0, firstEye - 2); j <= firstEye && !hair; j++) {
    const r = rows[j];
    const l = r.search(/[^.]/);
    if (l >= 0 && r[l + 1] && r[l + 1] !== skin && r[l + 1] !== outline) hair = r[l + 1];
  }
  if (!hair) {
    const most = (text: string): string | undefined => {
      const n: Record<string, number> = {};
      for (const c of text) if (c !== '.' && c !== outline && c !== skin) n[c] = (n[c] ?? 0) + 1;
      return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0];
    };
    const cand = most(rows[Math.max(0, firstEye - 2)]);
    const brim = rows.slice(0, firstEye).some((r) => span(r) > span(rows[firstEye]) + 1);
    if (cand && !brim) hair = cand;
    // white or grey hair on top of the head (no hat)
    const top = most(rows.slice(0, Math.max(1, firstEye - 1)).join(''));
    if (top && lum(col(top)) > 150) hair = top;
  }
  if (!hair) { pal.push(lum(col(skin)) < 110 ? '#16100c' : '#3a2818'); hair = CH[pal.length - 1]; }
  const dom = (row: string): string => {
    const n: Record<string, number> = {};
    for (const c of row) if (c !== '.' && c !== outline) n[c] = (n[c] ?? 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? outline;
  };
  const coat = dom(rows.slice(H - 9, H - 4).join(''));
  let torsoStart = lastEye + 1;
  while (torsoStart < H - 4 && dom(rows[torsoStart]) !== coat) torsoStart++;
  const out = rows.map((r) => r.split(''));
  for (let j = 0; j < torsoStart; j++) {
    const row = out[j];
    const left = row.findIndex((c) => c !== '.');
    if (left < 0) continue;
    const right = row.length - 1 - left;
    for (let i = 0; i < row.length; i++) {
      if (i > right) row[i] = '.';
      else if (i === right && j >= firstEye - 1) row[i] = outline;
      else if (i === left) continue;
      else if (row[i] === outline && j >= firstEye && j <= lastEye) row[i] = hair; // the eyes
      else if (row[i] !== '.' && row[i] !== outline && (j >= firstEye - 1 || row[i] === skin)) row[i] = hair;
    }
  }
  const bounds = (row: string[]): [number, number] => [row.findIndex((c) => c !== '.'), row.length - 1 - [...row].reverse().findIndex((c) => c !== '.')];
  // The back of the head: the bare neck under the hairline, and an ear on each side.
  let lastHead = -1;
  for (let j = torsoStart - 1; j > firstEye && lastHead < 0; j--) if (out[j].includes(hair)) lastHead = j;
  if (lastHead > 0) {
    for (const [j, frac] of [[lastHead, 0.3], [lastHead - 1, 0.18]] as const) {
      const row = out[j];
      const [l, r] = bounds(row);
      const mid = (l + r) / 2;
      const half = Math.max(1, Math.round((r - l) * frac));
      for (let i = Math.ceil(mid - half); i <= Math.floor(mid + half); i++) if (row[i] === hair) row[i] = skin;
    }
    const earY = Math.min(lastHead - 2, Math.round((firstEye + lastEye) / 2));
    const row = out[earY];
    const [l, r] = bounds(row);
    if (l > 0 && r < row.length - 1) { row[l - 1] = outline; row[l] = skin; row[r] = skin; row[r + 1] = outline; }
  }
  // Coat back: a darker collar and a centre seam.
  const shade = (hex: string): string => '#' + [1, 3, 5].map((k) => Math.round(parseInt(hex.slice(k, k + 2), 16) * 0.72).toString(16).padStart(2, '0')).join('');
  pal.push(shade(col(coat)));
  const seam = CH[pal.length - 1];
  for (let j = torsoStart; j < H - 3; j++) {
    const row = out[j];
    const [left, right] = bounds(row);
    for (let i = left + 1; i < right; i++) {
      const c = row[i];
      const hand = c === skin && (i <= left + 2 || i >= right - 2);
      if (c !== outline && c !== coat && !hand) row[i] = coat;
    }
    const mid = Math.floor((left + right) / 2);
    if (j === torsoStart) { for (let i = mid - 2; i <= mid + 2; i++) if (row[i] === coat) row[i] = seam; }
    else if (j < H - 5 && row[mid] === coat) row[mid] = seam;
  }
  return { pal, rows: out.map((r) => r.join('')) };
}

/** Walk cycle poses: 0 stand, 1 left foot up, 2 both feet together with a hop, 3 right foot up. */
const POSES = [0, 1, 0, 2];
const HOP = [0, 0, 1, 0];
/** Side walk: stand, stride, legs together (hop), stride with the arm swung back. */
const SIDE_POSES = [0, 1, 0, 2];
const FRAMES = 60;
/** 30-33: the side walk with a gun out: the near arm is left off and drawn reaching for the gun. */
export const ARMED_FRAMES = { stand: 30, walk: [31, 32, 33, 32], hop: 32, front: 52, walkFront: [53, 54, 55, 54], back: 56, walkBack: [57, 58, 59, 58] };
/** Where the two shoulders are in the armless front/back frames: [left x, right x, y], frame pixels. */
const FRONT_SHOULDERS: Record<string, [number, number, number]> = {};
export function frontShouldersOf(key: string): [number, number, number] | null { return FRONT_SHOULDERS[key] ?? null; }
/** Where the near shoulder is in a side frame (frame pixels, facing right), by texture key. */
const SHOULDERS: Record<string, [number, number]> = {};
export function shoulderOf(key: string): [number, number] | null { return SHOULDERS[key] ?? null; }
/** Punch frames by stage (wind-up, half, full), bare-fisted and in brass knuckles; sideways, down and up. */
export const PUNCH_FRAMES = {
  bare: [8, 9, 14], brass: [15, 16, 17],
  downBare: [18, 19, 20], downBrass: [21, 22, 23],
  upBare: [24, 25, 26], upBrass: [27, 28, 29],
  // the other hand: 34-39 the far arm from the side, 40-51 mirrored toward and away from the camera
  bareL: [34, 35, 36], brassL: [37, 38, 39],
  downBareL: [40, 41, 42], downBrassL: [43, 44, 45],
  upBareL: [46, 47, 48], upBrassL: [49, 50, 51],
};

/** Skin and coat of a front-facing sprite, for drawing an arm and fist over it. */
function armColors(s: PixelSprite): { skin: string; coat: string; outline: string } {
  const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';
  const col = (c: string): string => s.pal[CH.indexOf(c)] ?? '#000000';
  const rows = s.rows;
  const H = rows.length;
  const outline = col(rows[H - 1].split('').find((c) => c !== '.') ?? 'a');
  let skin = '#d8a070';
  rows.forEach((row) => {
    for (let i = 1; i < row.length - 1; i++) {
      const c = row[i];
      const l = row[i - 1];
      if (c === '.' || l === '.' || l !== row[i + 1] || l === c) continue;
      if (lum(col(c)) > 45 || lum(col(l)) - lum(col(c)) < 40) continue;
      skin = col(l);
    }
  });
  const n: Record<string, number> = {};
  for (const r of rows.slice(H - 9, H - 4)) for (const c of r) if (c !== '.') n[c] = (n[c] ?? 0) + 1;
  const top = Object.entries(n).sort((a, b) => b[1] - a[1]).map(([c]) => col(c)).find((c) => c !== outline) ?? '#555555';
  return { skin, coat: top, outline };
}

/**
 * A punch thrown up or down the screen, drawn over a front (down) or back (up) frame: the arm from the
 * right shoulder and the fist, by stage (0 cocked, 1 half-way, 2 landed). Coming at the camera the fist
 * grows; going away it rises past the head.
 */
function vertPunch(ctx: CanvasRenderingContext2D, rows: string[], ox: number, oy: number, stage: number, up: boolean,
  col: { skin: string; coat: string; outline: string }, brass: boolean, otherHand = false): void {
  const H = rows.length;
  const bound = (r: string): [number, number] => [r.search(/[^.]/), r.length - 1 - r.split('').reverse().join('').search(/[^.]/)];
  const torso = H - 9;
  const [tl, tr] = bound(rows[torso]);
  const cx = (tl + tr) / 2;
  // the other hand is the same punch mirrored across the body
  const px = (x: number, y: number, w: number, h: number, c: string): void => {
    const xx = otherHand ? tl + tr + 1 - x - w : x;
    ctx.fillStyle = c; ctx.fillRect(ox + Math.round(xx * 2), oy + Math.round(y * 2), Math.round(w * 2), Math.round(h * 2));
  };
  const sx = tr - 1;
  const sy = torso + 1;
  // where the fist ends up, and how big it is (sprite pixels)
  const fist: [number, number, number] = up
    ? [[tr + 1, torso + 1, 2], [tr + 1, torso - 4, 2], [tr, 0, 1.5]][stage] as [number, number, number]
    : [[tr + 1, torso - 2, 2], [tr - 1, torso + 2, 2], [cx - 1, torso + 2, 2.5]][stage] as [number, number, number];
  const [fx, fy, fs] = fist;
  // the arm: a thick line of coat from the shoulder to the fist, outlined
  const steps = 10;
  for (const [w, c] of [[2.5, col.outline], [1.5, col.coat]] as const) {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = sx + (fx + fs / 2 - sx) * t;
      const y = sy + (fy + fs / 2 - sy) * t;
      px(x - w / 2, y - w / 2, w, w, c);
    }
  }
  // the fist: brass across the knuckles if he's wearing them
  px(fx - 0.5, fy - 0.5, fs + 1, fs + 1, col.outline);
  px(fx, fy, fs, fs, col.skin);
  if (brass) { px(fx, up ? fy : fy + fs - 1, fs, 1, '#c8962c'); px(fx + 0.5, up ? fy : fy + fs - 1, 1, 0.5, '#fff0a0'); }
  else px(fx, fy + fs - 1, fs, 0.5, 'rgba(0,0,0,0.25)');
  if (stage === 2) {
    // speed lines behind the punch
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    if (up) { for (const dx of [-1.5, fs + 0.5]) px(fx + dx, fy + fs + 1, 0.5, 3, 'rgba(255,255,255,0.8)'); }
    else { for (const dx of [-2, fs + 1.5]) px(fx + dx, fy + fs / 2 - 1, 0.5, 2.5, 'rgba(255,255,255,0.8)'); px(fx + fs / 2 - 0.25, fy + fs + 1, 0.5, 1.5, 'rgba(255,255,255,0.8)'); }
  }
}

/**
 * A walking character drawn at 2x into 48x48 frames, feet on the bottom edge.
 * Frames 0-3: profile facing right (stand, step, hop, step); 4-7: facing the camera; 8-9: punch wind-up and
 * half-extension; 10-13: from behind; 14: punch at full extension; 15-17: the punch in brass knuckles.
 */
export function makeSpriteCharacter(scene: Phaser.Scene, key: string, src: PixelSprite): void {
  if (scene.textures.exists(key)) return;
  // pad the art to the full frame width so punches and strides have room
  const padW = FW / 2;
  const CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';
  const s: PixelSprite = { pal: [...src.pal, '#c8962c', '#fff0a0'], rows: src.rows.map((r) => {
    const extra = Math.max(0, padW - r.length);
    return '.'.repeat(Math.floor(extra / 2)) + r + '.'.repeat(Math.ceil(extra / 2));
  }) };
  const c = document.createElement('canvas');
  const brass: [string, string] = [CHARS[s.pal.length - 2], CHARS[s.pal.length - 1]];
  c.width = FW * FRAMES;
  const back = backSprite(s);
  c.height = FH;
  const ctx = c.getContext('2d')!;
  const arm = armColors(s);
  const armStart = eyeRow(s) + 4;
  for (let f = 0; f < FRAMES; f++) {
    const k = f % 4;
    if (f >= 52) {
      // a gun out, from the front (52-55) or the back (56-59): no arms at the sides, no swing
      const backView = f >= 56;
      const spr = backView ? back : s;
      const { rows: bare, shoulders } = armlessRows(spr.rows, armStart);
      const rows = stepRows(bare, POSES[k]);
      const hop = HOP[k] * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(f * FW + FW / 2, FH - 2, hop ? 10 : 12, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const ox = Math.floor((FW - rows[0].length * 2) / 2);
      const oy = FH - 1 - rows.length * 2 - hop;
      paint(ctx, spr, f * FW + ox, oy, 2, rows);
      if (f === 52) FRONT_SHOULDERS[key] = [ox + (shoulders[0] + 0.5) * 2, ox + (shoulders[1] + 0.5) * 2, oy + (shoulders[2] + 0.5) * 2];
      continue;
    }
    if (f >= 40) {
      // the other hand, toward (40-45) or away from (46-51) the camera
      const up = f >= 46;
      const brassOn = (f - 40) % 6 >= 3;
      const stage = (f - 40) % 3;
      const spr = up ? back : s;
      const rows = stepRows(spr.rows, 0);
      const bob = stage === 2 ? (up ? 1 : 0) : 0;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(f * FW + FW / 2, FH - 2, 12, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const ox = f * FW + Math.floor((FW - rows[0].length * 2) / 2);
      const oy = FH - 1 - rows.length * 2 - bob * 2;
      paint(ctx, spr, ox, oy, 2, rows);
      vertPunch(ctx, rows, ox, oy, stage, up, arm, brassOn, true);
      continue;
    }
    if (f >= 34) {
      // the other hand from the side: the far arm's jab, bare (34-36) or in brass (37-39)
      const pose = 3 + (f - 34) % 3;
      const rows = profileRows(s, s.rows, pose, f >= 37 ? brass : undefined, false, true);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(f * FW + FW / 2, FH - 2, 12, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      paint(ctx, s, f * FW + Math.floor((FW - rows[0].length * 2) / 2), FH - 1 - rows.length * 2, 2, rows);
      continue;
    }
    if (f >= 30) {
      // side walk with a gun out: no near arm (it's drawn reaching for the gun)
      filmShoulder = null;
      const rows = profileRows(s, s.rows, SIDE_POSES[k], undefined, true);
      const hop = HOP[k] * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(f * FW + FW / 2, FH - 2, hop ? 10 : 12, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const ox = Math.floor((FW - rows[0].length * 2) / 2);
      const oy = FH - 1 - rows.length * 2 - hop;
      paint(ctx, s, f * FW + ox, oy, 2, rows);
      if (f === 30 && filmShoulder) SHOULDERS[key] = [ox + (filmShoulder[0] + 0.5) * 2, oy + (filmShoulder[1] + 0.5) * 2];
      continue;
    }
    if (f >= 18) {
      // up and down punches: 18-23 toward the camera (bare, brass), 24-29 away from it
      const up = f >= 24;
      const brassOn = (f - 18) % 6 >= 3;
      const stage = (f - 18) % 3;
      const spr = up ? back : s;
      const rows = stepRows(spr.rows, 0);
      const bob = stage === 2 ? (up ? 1 : 0) : 0;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(f * FW + FW / 2, FH - 2, 12, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const ox = f * FW + Math.floor((FW - rows[0].length * 2) / 2);
      const oy = FH - 1 - rows.length * 2 - bob * 2;
      paint(ctx, spr, ox, oy, 2, rows);
      vertPunch(ctx, rows, ox, oy, stage, up, arm, brassOn);
      continue;
    }
    if (f >= 14) {
      // extra punch frames: 14 full hit; 15-17 wind-up / half / full in brass knuckles
      const pose = f === 14 ? 5 : f - 12;
      const rows = profileRows(s, s.rows, pose, f >= 15 ? brass : undefined);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(f * FW + FW / 2, FH - 2, 12, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      paint(ctx, s, f * FW + Math.floor((FW - rows[0].length * 2) / 2), FH - 1 - rows.length * 2, 2, rows);
      continue;
    }
    if (f >= 10) {
      const rows = stepRows(back.rows, POSES[(f - 10) % 4]);
      const hop = HOP[(f - 10) % 4] * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(f * FW + FW / 2, FH - 2, hop ? 10 : 12, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      paint(ctx, back, f * FW + Math.floor((FW - rows[0].length * 2) / 2), FH - 1 - rows.length * 2 - hop, 2, rows);
      continue;
    }
    const rows = f >= 8 ? profileRows(s, s.rows, f === 8 ? 3 : 4) : f < 4 ? profileRows(s, s.rows, SIDE_POSES[k]) : stepRows(s.rows, POSES[k]);
    const hop = f >= 8 ? 0 : HOP[k] * 2;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(f * FW + FW / 2, FH - 2, hop ? 10 : 12, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    paint(ctx, s, f * FW + Math.floor((FW - rows[0].length * 2) / 2), FH - 1 - rows.length * 2 - hop, 2, rows);
  }
  const tex = scene.textures.addCanvas(key, c)!;
  for (let f = 0; f < FRAMES; f++) tex.add(f, 0, f * FW, 0, FW, FH);
  scene.anims.create({ key: key + '_walk', frames: [1, 2, 3, 2].map((frame) => ({ key, frame })), frameRate: 9, repeat: -1 });
  scene.anims.create({ key: key + '_walkf', frames: [5, 6, 7, 6].map((frame) => ({ key, frame })), frameRate: 9, repeat: -1 });
  scene.anims.create({ key: key + '_walkb', frames: [11, 12, 13, 12].map((frame) => ({ key, frame })), frameRate: 9, repeat: -1 });
  scene.anims.create({ key: key + '_walkg', frames: ARMED_FRAMES.walk.map((frame) => ({ key, frame })), frameRate: 9, repeat: -1 });
  scene.anims.create({ key: key + '_walkgf', frames: ARMED_FRAMES.walkFront.map((frame) => ({ key, frame })), frameRate: 9, repeat: -1 });
  scene.anims.create({ key: key + '_walkgb', frames: ARMED_FRAMES.walkBack.map((frame) => ({ key, frame })), frameRate: 9, repeat: -1 });
}

/** A single still image of a sprite at an integer scale. */
export function makeSpriteImage(scene: Phaser.Scene, key: string, name: string, px = 1): string {
  if (scene.textures.exists(key)) return key;
  const s = SPRITES[name];
  const c = document.createElement('canvas');
  c.width = s.rows[0].length * px;
  c.height = s.rows.length * px;
  paint(c.getContext('2d')!, s, 0, 0, px);
  scene.textures.addCanvas(key, c);
  return key;
}

/** Halve a sprite (2x2 blocks keep their most common color) so held guns match the characters' pixel size. */
function halve(s: PixelSprite): PixelSprite {
  const rows: string[] = [];
  for (let j = 0; j < s.rows.length; j += 2) {
    let r = '';
    for (let i = 0; i < s.rows[0].length; i += 2) {
      const cells = [s.rows[j]?.[i], s.rows[j]?.[i + 1], s.rows[j + 1]?.[i], s.rows[j + 1]?.[i + 1]].filter((v): v is string => !!v && v !== '.');
      if (cells.length < 2) { r += '.'; continue; }
      const count: Record<string, number> = {};
      for (const v of cells) count[v] = (count[v] ?? 0) + 1;
      r += Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
    }
    rows.push(r);
  }
  return { pal: s.pal, rows };
}

/** Weapon id -> sheet sprite. */
export const WEAPON_ART: Record<string, string> = {
  m1911: 'wpn_m1911', dualPistols: 'wpn_m1911', revolver: 'wpn_revolver', silencedPistol: 'wpn_silenced',
  thompson: 'wpn_thompson', shotgun: 'wpn_shotgun', springfield: 'wpn_springfield', sawedoff: 'wpn_sawedoff',
  brassKnuckles: 'wpn_knuckles', blackjack: 'wpn_blackjack', blackjackEnemy: 'wpn_blackjack', nightstick: 'wpn_nightstick', switchblade: 'wpn_switchblade',
};

/** Texture for the gun an actor holds ('held_<weaponId>'), or null if the weapon has no art. */
export function heldWeaponKey(scene: Phaser.Scene, weaponId: string): string | null {
  const name = WEAPON_ART[weaponId];
  if (!name) return null;
  const key = 'held_' + weaponId;
  if (scene.textures.exists(key)) return key;
  const s = halve(SPRITES[name]);
  const c = document.createElement('canvas');
  c.width = s.rows[0].length;
  c.height = s.rows.length;
  paint(c.getContext('2d')!, s, 0, 0, 1);
  scene.textures.addCanvas(key, c);
  return key;
}

/** Full-size weapon icon for HUD and shop ('icon_<weaponId>'). */
export function weaponIconKey(scene: Phaser.Scene, weaponId: string): string | null {
  const name = WEAPON_ART[weaponId];
  return name ? makeSpriteImage(scene, 'icon_' + weaponId, name) : null;
}

/** Replace the procedural pickups with the sheet art. */
export function makeSpritePickups(scene: Phaser.Scene): void {
  for (const [key, name] of [['medkit', 'wpn_medkit'], ['ammo', 'wpn_ammo'], ['drum', 'wpn_drum'], ['shells', 'wpn_shells']] as const) {
    if (scene.textures.exists(key)) scene.textures.remove(key);
    makeSpriteImage(scene, key, name);
  }
}

const CARS = ['veh_packard', 'veh_ford', 'veh_fbi', 'veh_taxi'];

/** Pick a vehicle sprite from a key/label/color hint. */
export function vehicleSpriteFor(hint: string): string {
  const h = hint.toLowerCase();
  const rules: [RegExp, string][] = [
    [/police|cop|cruiser|chaser_ford/, 'veh_police'], [/taxi|cab/, 'veh_taxi'], [/fbi|fed/, 'veh_fbi'],
    [/limo|morrow|cadillac/, 'veh_limo'], [/armor|payroll/, 'veh_armored'], [/army|military/, 'veh_army'],
    [/pickup|ferro|chaser_truck/, 'veh_pickup'], [/truck|bus|delivery|van/, 'veh_delivery'],
    [/roadster cream|sports cream/, 'veh_roadster2'], [/roadster|sports/, 'veh_roadster'],
    [/packard/, 'veh_packard'], [/ford|coupe/, 'veh_ford'],
  ];
  for (const [re, name] of rules) if (re.test(h)) return name;
  let n = 0;
  for (const ch of h) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return CARS[n % CARS.length];
}

/**
 * Top-down vehicle from the sheet, scaled by an integer to roughly fill w x h,
 * turned sideways when the footprint is wider than tall. Returns false if it fell back.
 */
export function makeSpriteVehicle(scene: Phaser.Scene, key: string, w: number, h: number, hint: string): void {
  if (scene.textures.exists(key)) return;
  const s = SPRITES[vehicleSpriteFor(hint)];
  const sw = s.rows[0].length;
  const sh = s.rows.length;
  const sideways = w > h;
  const [fw, fh] = sideways ? [h, w] : [w, h];
  const px = Math.max(1, Math.round(Math.min(fw / sw, fh / sh)));
  const iw = sw * px + 2;
  const ih = sh * px + 2;
  const c = document.createElement('canvas');
  c.width = sideways ? ih : iw;
  c.height = sideways ? iw : ih;
  const ctx = c.getContext('2d')!;
  if (sideways) {
    ctx.translate(ih, 0);
    ctx.rotate(Math.PI / 2);
  }
  // outline first (the sheet trucks lost theirs), then the body
  const rows = s.rows;
  ctx.fillStyle = OUTLINE;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] !== '.') ctx.fillRect(i * px, j * px, px + 2, px + 2);
  });
  paint(ctx, s, 1, 1, px);
  shadeVehicle(c);
  scene.textures.addCanvas(key, c);
}

/**
 * Give a flat sheet car some volume: a bevel lit from the top left, a shine along the paint, a glint
 * across the glass, and a soft shadow on the road. Works on the finished (already turned) canvas.
 */
function shadeVehicle(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= W || y >= H ? -1 : (y * W + x) * 4);
  const solid = (x: number, y: number): boolean => { const i = at(x, y); return i >= 0 && d[i + 3] > 0; };
  const lum = (i: number): number => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  const dark = (x: number, y: number): boolean => { const i = at(x, y); return i < 0 || d[i + 3] === 0 || lum(i) < 40; };
  const out = new Uint8ClampedArray(d);
  const add = (i: number, v: number): void => { out[i] = d[i] + v; out[i + 1] = d[i + 1] + v; out[i + 2] = d[i + 2] + v; };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = at(x, y);
      if (d[i + 3] === 0 || lum(i) < 40) continue;
      const glass = d[i + 2] > d[i] + 12 && lum(i) > 90;
      // bevel: light falls from the top left
      if (dark(x, y - 1) || dark(x - 1, y)) add(i, 38);
      else if (dark(x, y + 1) || dark(x + 1, y)) add(i, -40);
      else if (dark(x, y - 2) || dark(x - 2, y)) add(i, 16);
      // a glint running diagonally across the glass
      if (glass && (x + y) % 9 === 0) add(i, 55);
    }
  }
  // a long soft shine down the paint, one third of the way across
  const horizontal = W > H;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = at(x, y);
      if (d[i + 3] === 0 || lum(i) < 40 || d[i + 2] > d[i] + 12) continue;
      const k = horizontal ? y / H : x / W;
      if (k > 0.26 && k < 0.33) add(i, 24);
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
  // the shadow it throws on the road, a little down and to the right
  const sh = document.createElement('canvas');
  sh.width = W; sh.height = H;
  const sctx = sh.getContext('2d')!;
  sctx.drawImage(c, 0, 0);
  sctx.globalCompositeOperation = 'source-in';
  sctx.fillStyle = 'rgba(0,0,0,0.38)';
  sctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(sh, 2, 3);
  ctx.globalCompositeOperation = 'source-over';
  void solid;
}

const BLOOD = ['#8a1018', '#a8141c', '#6a0c10'];
const MUD = ['#5e4528', '#4a3620', '#6e5434'];

/**
 * A bloodied copy of a character texture ('<key>_b<level>', level 1-3): dark red spatter on the
 * face, clothes and hands, at the same spots in every frame so it doesn't flicker while walking.
 */
export function bloodVariant(scene: Phaser.Scene, key: string, level: number, mud = 0): string {
  const vkey = mud ? `${key}_b${level}m${mud}` : `${key}_b${level}`;
  if (scene.textures.exists(vkey)) return vkey;
  const srcTex = scene.textures.get(key);
  const src = srcTex.getSourceImage() as HTMLCanvasElement;
  const frames = srcTex.getFrameNames().map(Number).filter((n) => !Number.isNaN(n));
  const fw = srcTex.get(0).width;
  const fh = srcTex.get(0).height;
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  // seeded spots, the same for every frame
  let seed = 0;
  for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = (): number => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) / 16777216; };
  const spots: { x: number; y: number; c: number[] }[] = [];
  for (let i = 0; i < level * 5; i++) {
    const cx = 12 + Math.floor(rnd() * 12) * 2;
    const cy = 10 + Math.floor(rnd() * 17) * 2;
    const hex = BLOOD[Math.floor(rnd() * BLOOD.length)];
    const col = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) spots.push({ x: cx + (k === 1 ? 2 : 0), y: cy + (k === 2 ? 2 : 0), c: col });
  }
  // mud: splashed on the shoes and trouser legs, thicker the lower it is
  for (let i = 0; i < mud * 9; i++) {
    const cx = 14 + Math.floor(rnd() * 10) * 2;
    const cy = 46 - Math.floor(Math.pow(rnd(), 1.6) * 7) * 2;
    const hex = MUD[Math.floor(rnd() * MUD.length)];
    const col = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
    spots.push({ x: cx, y: cy, c: col });
    if (rnd() < 0.5) spots.push({ x: cx + 2, y: cy, c: col });
  }
  for (const f of frames) {
    for (const sp of spots) {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const x = f * fw + sp.x + dx;
          const y = sp.y + dy;
          if (x >= c.width || y >= fh) continue;
          const o = (y * c.width + x) * 4;
          if (d[o + 3] < 250) continue; // only on the character, not the shadow or the air
          if (0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2] < 35) continue; // keep outlines crisp
          d[o] = sp.c[0]; d[o + 1] = sp.c[1]; d[o + 2] = sp.c[2];
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = scene.textures.addCanvas(vkey, c)!;
  for (const f of frames) tex.add(f, 0, f * fw, 0, fw, fh);
  for (const [suffix, seq] of [['_walk', [1, 2, 3, 2]], ['_walkf', [5, 6, 7, 6]], ['_walkb', [11, 12, 13, 12]], ['_walkg', [31, 32, 33, 32]], ['_walkgf', [53, 54, 55, 54]], ['_walkgb', [57, 58, 59, 58]]] as const) {
    if (seq.every((fr) => frames.includes(fr))) scene.anims.create({ key: vkey + suffix, frames: seq.map((frame) => ({ key: vkey, frame })), frameRate: 9, repeat: -1 });
  }
  return vkey;
}



/**
 * A small fist in this character's skin, for holding a gun: 3x3 sprite pixels at 2x (6x6), outlined.
 * Texture key `hand_<skin>`.
 */
export function makeHand(scene: Phaser.Scene, src: PixelSprite | null): string {
  const col = src ? armColors(src) : { skin: '#e0a878', outline: '#15121a', coat: '#555555' };
  const key = 'hand_' + col.skin.replace('#', '');
  if (scene.textures.exists(key)) return key;
  const c = document.createElement('canvas');
  c.width = 6; c.height = 6;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = col.outline; ctx.fillRect(1, 0, 4, 6); ctx.fillRect(0, 1, 6, 4);
  ctx.fillStyle = col.skin; ctx.fillRect(1, 1, 4, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(1, 4, 4, 1);
  scene.textures.addCanvas(key, c);
  return key;
}

/** A character set up for the ending films: where their shoulder is, and how long their arm is (frame pixels). */
export interface FilmRig { body: string; arm: string; shoulder: [number, number]; armLen: number }
const RIGS: Record<string, FilmRig> = {};

/**
 * The ending films' version of a character, from the side: texture `${key}_film` with frames
 * 0 standing and 1 sitting, both without the near arm, and `${key}_arm`, that arm on its own (sleeve and
 * fist, pointing right, pivot at its left end) so it can swing up from the shoulder with a gun in hand.
 */
export function makeFilmRig(scene: Phaser.Scene, key: string, src: PixelSprite): FilmRig {
  if (RIGS[key] && scene.textures.exists(RIGS[key].body)) return RIGS[key];
  const padW = FW / 2;
  const s: PixelSprite = { pal: [...src.pal], rows: src.rows.map((r) => {
    const extra = Math.max(0, padW - r.length);
    return '.'.repeat(Math.floor(extra / 2)) + r + '.'.repeat(Math.ceil(extra / 2));
  }) };
  const c = document.createElement('canvas');
  c.width = FW * 3;
  c.height = FH;
  const ctx = c.getContext('2d')!;
  let shoulder: [number, number] = [FW / 2, FH / 2];
  // frame 2: sitting with their back to us (legs over the edge, out of sight)
  {
    const back = backSprite(s);
    const rows = back.rows.slice(0, back.rows.length - 3);
    paint(ctx, back, 2 * FW + Math.floor((FW - rows[0].length * 2) / 2), FH - 1 - rows.length * 2, 2, rows);
  }
  [6, 7].forEach((pose, f) => {
    filmShoulder = null;
    const rows = profileRows(s, s.rows, pose);
    const ox = f * FW + Math.floor((FW - rows[0].length * 2) / 2);
    const oy = FH - 1 - rows.length * 2;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(f * FW + FW / 2, FH - 2, 12, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    paint(ctx, s, ox, oy, 2, rows);
    if (f === 0 && filmShoulder) shoulder = [ox + (filmShoulder[0] + 0.5) * 2, oy + (filmShoulder[1] + 0.5) * 2];
  });
  const body = key + '_film';
  const tex = scene.textures.addCanvas(body, c)!;
  tex.add(0, 0, 0, 0, FW, FH);
  tex.add(1, 0, FW, 0, FW, FH);
  tex.add(2, 0, 2 * FW, 0, FW, FH);
  // the arm: a slim outlined sleeve and a small fist, drawn finer than the body so the hand stays
  // in proportion to the chibi head (at the body's 2x pixels it came out the size of a face)
  const col = armColors(s);
  const len = 7;
  const a = document.createElement('canvas');
  a.width = len * 2 + 4;
  a.height = 4;
  const actx = a.getContext('2d')!;
  const px = (x: number, y: number, w: number, h: number, cc: string): void => { actx.fillStyle = cc; actx.fillRect(x, y, w, h); };
  px(0, 0, len * 2, 4, col.outline);
  px(0, 1, len * 2, 2, col.coat);
  px(len * 2 - 1, 0, 5, 4, col.outline);
  px(len * 2, 1, 3, 2, col.skin);
  const arm = key + '_arm';
  scene.textures.addCanvas(arm, a);
  RIGS[key] = { body, arm, shoulder, armLen: len * 2 };
  return RIGS[key];
}

/**
 * A sleeve in this character's coat, for an arm reaching from the shoulder to the gun: 8x6, outlined
 * top and bottom, pivot at its left end; stretched along x to the hand. Texture key `sleeve_<coat>`.
 */
export function makeSleeve(scene: Phaser.Scene, src: PixelSprite | null): string {
  const col = src ? armColors(src) : { skin: '#e0a878', outline: '#15121a', coat: '#555555' };
  const key = 'sleeve_' + col.coat.replace('#', '');
  if (scene.textures.exists(key)) return key;
  const c = document.createElement('canvas');
  c.width = 8; c.height = 6;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = col.outline; ctx.fillRect(0, 0, 8, 6);
  ctx.fillStyle = col.coat; ctx.fillRect(0, 2, 8, 2);
  scene.textures.addCanvas(key, c);
  return key;
}
