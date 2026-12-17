import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { txt } from '../systems/ui';
import { settings } from '../systems/settings';
import type { OverlayData } from './overlay';
import { finishOverlay } from './overlay';

/** Something to mark on the map, in tiles. */
export interface MapMark { x: number; y: number; color: number; label?: string; shape?: 'dot' | 'star' | 'square' }
interface MapData extends OverlayData { title: string; rows: string[]; you: [number, number]; marks: MapMark[] }

/** What each map character looks like from above. */
const COLORS: Record<string, number> = {
  '#': 0x3a3034, '=': 0x4a4a50, '.': 0x8a8680, '_': 0x6a6660, ':': 0x7a5a40, ';': 0x6a5a48, '~': 0x2a4a6a,
  c: 0x7a5a30, L: 0x8a8680, R: 0x6a6660,
};

/**
 * The map, on M: the whole place shrunk to fit, where you are, and what's worth going to
 * (the next job, your safehouses and rackets, side stories). M or Esc closes it.
 */
export class MapScene extends Phaser.Scene {
  constructor() { super('Map'); }

  create(data: MapData): void {
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c, 0.94).setOrigin(0);
    const rows = data.rows;
    const h = rows.length, w = Math.max(...rows.map((r) => r.length));
    const top = 24, bottom = 30;
    const px = Math.max(0.5, Math.min((WIDTH - 20) / w, (HEIGHT - top - bottom) / h));
    const ox = Math.round((WIDTH - w * px) / 2), oy = top + Math.round((HEIGHT - top - bottom - h * px) / 2);
    const g = this.add.graphics();
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const c = COLORS[row[x]] ?? (row[x] === ' ' ? undefined : 0x5a5650);
        if (c === undefined) continue;
        g.fillStyle(c).fillRect(ox + x * px, oy + y * px, Math.ceil(px), Math.ceil(px));
      }
    });
    g.lineStyle(1, 0x5a4a3a).strokeRect(ox - 1, oy - 1, w * px + 2, h * px + 2);
    const at = (tx: number, ty: number): [number, number] => [ox + (tx + 0.5) * px, oy + (ty + 0.5) * px];
    const labels: [number, string][] = [];
    for (const m of data.marks) {
      const [x, y] = at(m.x, m.y);
      if (m.shape === 'star') this.add.star(x, y, 5, 2, 5, m.color).setStrokeStyle(1, 0x15121a);
      else if (m.shape === 'square') this.add.rectangle(x, y, 5, 5, m.color).setStrokeStyle(1, 0x15121a);
      else this.add.circle(x, y, 2.5, m.color).setStrokeStyle(1, 0x15121a);
      if (m.label && !labels.some(([c]) => c === m.color)) labels.push([m.color, m.label]);
    }
    const [yx, yy] = at(data.you[0], data.you[1]);
    const me = this.add.triangle(yx, yy, 0, 6, 3, 0, 6, 6, 0xffffff).setStrokeStyle(1, 0x15121a);
    this.tweens.add({ targets: me, scale: 1.6, duration: 450, yoyo: true, repeat: -1 });
    txt(this, 10, 6, data.title.toUpperCase(), 0xffb347, 2);
    // legend along the bottom
    let lx = 10;
    [[0xffffff, 'You'] as [number, string], ...labels].forEach(([c, l]) => {
      this.add.rectangle(lx + 3, HEIGHT - 18, 5, 5, c);
      const t = txt(this, lx + 10, HEIGHT - 22, l, 0xa89c84);
      lx += t.width + 22;
    });
    txt(this, WIDTH - 10, HEIGHT - 11, `${settings.keys.map} / Esc  close`, 0x5a5448).setOrigin(1, 0);
    const close = (): void => finishOverlay(this, data);
    this.input.keyboard!.once('keydown-ESC', close);
    this.input.keyboard!.once(`keydown-${settings.keys.map}`, close);
  }
}
