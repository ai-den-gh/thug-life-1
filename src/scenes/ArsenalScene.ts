import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { audio } from '../systems/audio';
import { txt } from '../systems/ui';
import { heldWeaponKey } from '../systems/sprites';
import { finishOverlay, type OverlayData } from './overlay';
import weaponsData from '../data/weapons.json';

interface ArsenalData extends OverlayData {
  /** Gun ids you can take out, in order. */
  guns: string[];
  /** What's in your hand now (a gun id, or null for fists). */
  current: string | null;
  /** Called with the gun chosen, or null to put it away and use your fists. */
  onPick: (id: string | null) => void;
}

const WEAPONS = weaponsData as Record<string, { name: string; damage: number; magazine?: number; auto?: boolean; pellets?: number; silenced?: boolean; dual?: boolean }>;

const CX = WIDTH / 2;
const CY = HEIGHT / 2 + 6;
const R_OUT = 92;
const R_IN = 34;
const R_ICON = (R_OUT + R_IN) / 2;

/**
 * The gun wheel: a ring of slices around the middle of the screen, one per choice (fists first, at
 * the top, then your three guns clockwise), each with its pixel art. Point the mouse at a slice (or
 * press its number) and click to take it out; ESC or V keeps what you've got.
 */
export class ArsenalScene extends Phaser.Scene {
  constructor() { super('Arsenal'); }

  create(data: ArsenalData): void {
    const options: (string | null)[] = [null, ...data.guns];
    const n = options.length;
    const step = (Math.PI * 2) / n;
    // slice i is centred on angle a(i), starting straight up
    const a = (i: number): number => -Math.PI / 2 + i * step;
    let hover = Math.max(0, options.indexOf(data.current));

    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c, 0.6).setOrigin(0);
    const ring = this.add.graphics();
    const name = txt(this, CX, CY - 7, '', 0xffb347).setOrigin(0.5);
    const tags = txt(this, CX, CY + 4, '', 0x8a8070).setOrigin(0.5);
    txt(this, CX, CY + R_OUT + 12, 'Point and click, or 0-' + (n - 1) + '.  ESC / V: keep what you have', 0x8a8070).setOrigin(0.5);

    // the art in each slice: the gun from the weapons sheet, or a fist for "gun away"
    options.forEach((id, i) => {
      const x = CX + Math.cos(a(i)) * R_ICON;
      const y = CY + Math.sin(a(i)) * R_ICON;
      const key = id ? heldWeaponKey(this, id) : null;
      if (key) {
        const img = this.add.image(x, y - 3, key);
        const sc = Math.min(3, 46 / img.width, 26 / img.height);
        img.setScale(sc);
        if (WEAPONS[id!]?.dual) this.add.image(x + 6, y + 3, key).setScale(sc).setAlpha(0.85);
      } else this.fist(x, y - 3);
      txt(this, x, y + 14, String(i), 0x6a6458).setOrigin(0.5);
      if (id === data.current || (!id && data.current === null)) this.add.circle(x + 18, y - 14, 3, 0x9fc27a);
    });

    const draw = (): void => {
      ring.clear();
      options.forEach((_id, i) => {
        const from = a(i) - step / 2 + 0.03;
        const to = a(i) + step / 2 - 0.03;
        const on = i === hover;
        ring.fillStyle(on ? 0x3a2a14 : 0x16141a, on ? 0.96 : 0.9);
        ring.beginPath();
        ring.arc(CX, CY, R_OUT, from, to, false);
        ring.arc(CX, CY, R_IN, to, from, true);
        ring.closePath();
        ring.fillPath();
        ring.lineStyle(on ? 2 : 1, on ? 0xffb347 : 0x3a3640, 1);
        ring.strokePath();
      });
      ring.fillStyle(0x0e0c10, 0.95).fillCircle(CX, CY, R_IN - 3);
      const id = options[hover];
      const w = id ? WEAPONS[id] : null;
      name.setText(w ? w.name : 'Fists');
      tags.setText(w ? [w.auto ? 'automatic' : '', w.pellets ? 'spread' : '', w.silenced ? 'silenced' : '', w.dual ? 'two guns' : ''].filter(Boolean).join(', ') || `${w.damage} dmg` : 'gun away');
    };
    draw();

    const pick = (i: number): void => {
      audio.reload();
      data.onPick(options[i]);
      finishOverlay(this, data);
    };
    const sliceAt = (px: number, py: number): number | null => {
      const d = Phaser.Math.Distance.Between(CX, CY, px, py);
      if (d < 14) return null;
      const ang = Phaser.Math.Angle.Wrap(Math.atan2(py - CY, px - CX) + Math.PI / 2 + step / 2);
      return Math.floor(((ang + Math.PI * 2) % (Math.PI * 2)) / step) % n;
    };
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const i = sliceAt(p.x, p.y);
      if (i !== null && i !== hover) { hover = i; audio.blip(); draw(); }
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const i = sliceAt(p.x, p.y);
      if (i !== null) pick(i);
    });
    this.input.keyboard!.on('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'v' || e.key === 'V') { finishOverlay(this, data); return; }
      if (e.key === 'Enter' || e.key === ' ') { pick(hover); return; }
      const k = Number(e.key);
      if (Number.isInteger(k) && k >= 0 && k < n) pick(k);
    });
  }

  /** A small pixel fist, knuckles forward. */
  private fist(x: number, y: number): void {
    const g = this.add.graphics();
    const P = 3;
    const px = (cx: number, cy: number, w: number, h: number, c: number): void => { g.fillStyle(c).fillRect(x + cx * P, y + cy * P, w * P, h * P); };
    px(-4, -3, 8, 6, 0x1a1214);
    px(-3, -2, 6, 4, 0xe0a878);
    px(-3, -2, 6, 1, 0xf0c098);
    for (let k = 0; k < 3; k++) px(-2 + k * 2, -1, 1, 1, 0xb07850);
    px(-4, 3, 4, 2, 0x1a1214);
    px(-3, 3, 2, 1, 0xe0a878);
  }
}
