import Phaser from 'phaser';
import { TILE } from '../config';
import { MISSIONS } from '../data';
import { cityMap, CITY_ROWS } from './cityMap';
import { audio } from './audio';
import type { MissionScene } from '../scenes/MissionScene';

/**
 * Things to find, kept across every playthrough:
 * - one matchbook or baseball card hidden somewhere in each job,
 * - twelve torn pages of Morrow's old ledger blowing around the city.
 */
const KEY = 'brickrow.found';
export const LEDGER_PAGES = 12;

const MATCHBOOKS = ['The Blue Note', 'Club Havana', 'The Olive Branch', 'Hotel Wexler', 'The Copper Kettle', 'Lakeshore Casino', "Sully's Tap", 'The Gilded Cage', 'Moonglow Ballroom', 'The Anchor Inn'];
const CARDS = ['Lefty Moran, Gulls', 'Babe Kowalczyk, Gulls', 'Smokey Dunne, Stevedores', 'Hank "The Crane" Oller, Gulls', 'Dutch Rinaldi, Stevedores', 'Red Fennimore, Gulls', 'Ace Tolliver, Stevedores', 'Whitey Polk, Gulls'];

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export function foundSet(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]); } catch { return new Set(); }
}

function markFound(id: string): number {
  const s = foundSet();
  s.add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* ignore */ }
  return s.size;
}

/** Every job that hides something (the story missions and flashbacks, not the city or drives). */
function jobs(): string[] {
  return Object.keys(MISSIONS).filter((id) => !id.startsWith('__')).sort();
}

export function collectibleTotal(): number { return jobs().length + LEDGER_PAGES; }

/** What a job hides: a matchbook or a baseball card, and its name. */
function itemFor(id: string): { kind: 'matchbook' | 'card'; name: string } {
  const h = hash(id);
  return h % 2 ? { kind: 'matchbook', name: MATCHBOOKS[h % MATCHBOOKS.length] } : { kind: 'card', name: CARDS[h % CARDS.length] };
}

function texture(scene: Phaser.Scene, kind: 'matchbook' | 'card' | 'ledger'): string {
  const key = 'collect_' + kind;
  if (scene.textures.exists(key)) return key;
  const c = document.createElement('canvas');
  c.width = 10; c.height = 12;
  const x = c.getContext('2d')!;
  const R = (a: number, b: number, w: number, h: number, col: string): void => { x.fillStyle = col; x.fillRect(a, b, w, h); };
  R(0, 0, 10, 12, '#15121a');
  if (kind === 'matchbook') { R(1, 1, 8, 10, '#c83030'); R(1, 7, 8, 1, '#f0e0b0'); R(2, 3, 6, 2, '#f0c040'); }
  else if (kind === 'card') { R(1, 1, 8, 10, '#f0ece0'); R(2, 2, 6, 6, '#6a8ac8'); R(4, 3, 2, 2, '#e0a878'); R(3, 5, 4, 3, '#e8e8e8'); R(2, 9, 6, 1, '#2a2018'); }
  else { R(1, 1, 8, 10, '#e8dcb8'); for (let i = 0; i < 4; i++) R(2, 3 + i * 2, 6, 1, '#8a7a60'); R(1, 1, 8, 1, '#b02020'); }
  scene.textures.addCanvas(key, c);
  return key;
}

interface Item { id: string; label: string; img: Phaser.GameObjects.Image; glint: Phaser.GameObjects.Rectangle }

export class Collectibles {
  private items: Item[] = [];

  constructor(private s: MissionScene, missionId: string, map: string[], avoid: [number, number][]) {
    const found = foundSet();
    if (missionId === '__drive') return;
    if (missionId === '__city') {
      // ledger pages: on the pavement, spread out across town
      const { sidewalks } = cityMap();
      const spots = sidewalks.filter(([x, y]) => y < CITY_ROWS).sort((a, b) => hash(`p${a}`) - hash(`p${b}`));
      const chosen: [number, number][] = [];
      for (const sp of spots) {
        if (chosen.length >= LEDGER_PAGES) break;
        if (chosen.some(([x, y]) => Math.hypot(x - sp[0], y - sp[1]) < 18)) continue;
        chosen.push(sp);
      }
      chosen.forEach(([x, y], n) => { if (!found.has(`ledger:${n}`)) this.place(`ledger:${n}`, `Ledger page ${n + 1} of ${LEDGER_PAGES}`, 'ledger', x, y); });
      return;
    }
    const id = `job:${missionId}`;
    if (found.has(id)) return;
    // tucked into a floor tile away from where you start, the same one every time
    const floor: [number, number][] = [];
    map.forEach((row, y) => [...row].forEach((ch, x) => {
      if (!'._:;'.includes(ch)) return;
      if (avoid.some(([ax, ay]) => Math.hypot(ax - x, ay - y) < 6)) return;
      floor.push([x, y]);
    }));
    if (!floor.length) return;
    const [tx, ty] = floor[hash(missionId) % floor.length];
    const it = itemFor(missionId);
    this.place(id, it.kind === 'matchbook' ? `Matchbook: ${it.name}` : `Baseball card: ${it.name}`, it.kind, tx, ty);
  }

  private place(id: string, label: string, kind: 'matchbook' | 'card' | 'ledger', tx: number, ty: number): void {
    const x = tx * TILE + TILE / 2, y = ty * TILE + TILE / 2 + 6;
    const img = this.s.add.image(x, y, texture(this.s, kind)).setDepth(y - 20).setAngle((hash(id) % 40) - 20);
    const glint = this.s.add.rectangle(x + 3, y - 4, 2, 2, 0xffffff).setDepth(y - 19).setAlpha(0);
    this.s.tweens.add({ targets: glint, alpha: 1, duration: 300, yoyo: true, repeat: -1, repeatDelay: 1600 + (hash(id) % 900) });
    this.items.push({ id, label, img, glint });
  }

  update(px: number, py: number): void {
    for (const it of [...this.items]) {
      if (Phaser.Math.Distance.Between(px, py, it.img.x, it.img.y) > 18) continue;
      const n = markFound(it.id);
      audio.pickup();
      this.s.hud?.toast(`Found ${it.label}  (${n}/${collectibleTotal()})`);
      it.img.destroy(); it.glint.destroy();
      this.items.splice(this.items.indexOf(it), 1);
    }
  }
}
