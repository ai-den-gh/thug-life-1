import Phaser from 'phaser';
import { CHAR_W, FONT_KEY, sanitize } from './font';
import charactersData from '../data/characters.json';
import { hex } from '../config';

export type Txt = Phaser.GameObjects.BitmapText;

export function txt(scene: Phaser.Scene, x: number, y: number, s: string, color = 0xe8dcc0, scale = 1): Txt {
  const t = scene.add.bitmapText(x, y, FONT_KEY, sanitize(s), CHAR_W * scale);
  t.setTint(color);
  return t;
}

export function setTxt(t: Txt, s: string): void {
  t.setText(sanitize(s));
}

export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, alpha = 0.85): Phaser.GameObjects.Rectangle {
  return scene.add.rectangle(x, y, w, h, 0x15131a, alpha).setOrigin(0).setStrokeStyle(1, 0x5a5040);
}

const SPEAKERS = charactersData.speakers as Record<string, { name: string; color: string }>;
export function speakerInfo(id: string | undefined): { name: string; color: number } {
  const s = (id && SPEAKERS[id]) || { name: id ?? '', color: '#e8dcc0' };
  return { name: s.name, color: hex(s.color) };
}

/** Simple vertical menu operated by keyboard (arrows/WS + Enter/Space/E), mouse and gamepad. */
export interface MenuItem { label: string; action: () => void; disabled?: boolean }

export class Menu {
  private texts: Txt[] = [];
  private index = 0;
  private cursor: Txt;
  private padCooldown = 0;
  private onKey: (e: KeyboardEvent) => void;
  private alive = true;

  constructor(private scene: Phaser.Scene, private x: number, private y: number, private items: MenuItem[], private gap = 14) {
    this.cursor = txt(scene, x - 10, y, '>', 0xffb347);
    items.forEach((it, i) => {
      const t = txt(scene, x, y + i * gap, it.label, it.disabled ? 0x5a5448 : 0xe8dcc0);
      t.setInteractive({ useHandCursor: !it.disabled });
      t.on('pointerover', () => { if (!it.disabled) this.select(i); });
      t.on('pointerdown', () => { if (!it.disabled) { this.select(i); this.activate(); } });
      this.texts.push(t);
    });
    this.index = Math.max(0, items.findIndex((it) => !it.disabled));
    this.select(this.index);
    this.onKey = (e: KeyboardEvent): void => {
      if (!this.alive || !this.scene.scene.isActive()) return;
      if (['ArrowUp', 'KeyW'].includes(e.code)) this.move(-1);
      else if (['ArrowDown', 'KeyS'].includes(e.code)) this.move(1);
      else if (['Enter', 'Space', 'KeyE'].includes(e.code)) this.activate();
    };
    scene.input.keyboard!.on('keydown', this.onKey);
    scene.events.on('update', this.updatePad, this);
    scene.events.once('shutdown', () => this.destroy());
    // Ignore the key/click that opened this menu.
    this.padCooldown = scene.time.now + 250;
  }

  private updatePad(time: number): void {
    const pad = this.scene.input.gamepad?.getPad(0);
    if (!pad || time < this.padCooldown) return;
    const y = pad.leftStick.y;
    if (pad.up || y < -0.5) { this.move(-1); this.padCooldown = time + 220; }
    else if (pad.down || y > 0.5) { this.move(1); this.padCooldown = time + 220; }
    else if (pad.A) { this.activate(); this.padCooldown = time + 400; }
  }

  private move(d: number): void {
    let i = this.index;
    for (let n = 0; n < this.items.length; n++) {
      i = (i + d + this.items.length) % this.items.length;
      if (!this.items[i].disabled) break;
    }
    this.select(i);
  }

  private select(i: number): void {
    this.index = i;
    this.texts.forEach((t, j) => t.setTint(this.items[j].disabled ? 0x5a5448 : j === i ? 0xffb347 : 0xe8dcc0));
    this.cursor.setY(this.y + i * this.gap);
  }

  private activate(): void {
    if (!this.alive) return;
    const it = this.items[this.index];
    if (it && !it.disabled) it.action();
  }

  destroy(): void {
    if (!this.alive) return;
    this.alive = false;
    this.scene.input.keyboard?.off('keydown', this.onKey);
    this.scene.events.off('update', this.updatePad, this);
    this.texts.forEach((t) => t.destroy());
    this.cursor.destroy();
  }
}
