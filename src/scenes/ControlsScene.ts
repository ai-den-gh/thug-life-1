import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { audio } from '../systems/audio';
import { txt } from '../systems/ui';

/** Which keys do what, by section: each line is its keys (drawn as keycaps) and what they do. */
const SECTIONS: { title: string; rows: [string[], string][] }[] = [
  { title: 'ON FOOT', rows: [
    [['W', 'A', 'S', 'D'], 'move'],
    [['SHIFT'], 'sprint'],
    [['SPACE'], 'slide (Mo)'],
    [['E'], 'use, talk, open'],
    [['TAB', '1', '2', '3'], 'switch brother'],
  ] },
  { title: 'FIGHTING', rows: [
    [['MOUSE'], 'aim'],
    [['CLICK'], 'shoot'],
    [['F', 'R-CLICK'], 'punch / melee'],
    [['R'], 'reload'],
    [['V'], 'gun wheel'],
    [['X'], 'gun away / out'],
    [['C', 'WHEEL'], 'next gun'],
    [['Q'], 'special ability'],
    [['H'], 'first-aid kit'],
    [['G'], 'Molotov'],
  ] },
  { title: 'DRIVING', rows: [
    [['W'], 'gas'],
    [['S'], 'brake / reverse'],
    [['A', 'D'], 'steer'],
    [['E'], 'get in / out'],
  ] },
  { title: 'IN TOWN', rows: [
    [['E'], 'go inside, steal a car'],
    [['HOLD E'], 'pickpocket (from behind)'],
  ] },
  { title: 'GAME', rows: [
    [['ESC'], 'pause'],
    [['M'], 'mute'],
    [['F1'], 'debug overlay'],
  ] },
];

/** The controls, laid out as keycaps. Opened from the title screen or the pause menu; any click or ESC closes it. */
export class ControlsScene extends Phaser.Scene {
  constructor() { super('Controls'); }

  create(data: { from: string }): void {
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c, 0.94).setOrigin(0);
    txt(this, WIDTH / 2, 10, 'CONTROLS', 0xffb347, 2).setOrigin(0.5, 0);
    // two columns: on foot and fighting on the left, the rest on the right
    // each column: its left edge, where the descriptions start, and its sections
    const cols: [number, number, typeof SECTIONS][] = [[20, 84, SECTIONS.slice(0, 2)], [262, 312, SECTIONS.slice(2)]];
    for (const [x0, dx, secs] of cols) {
      let y = 34;
      for (const sec of secs) {
        txt(this, x0, y, sec.title, 0x9fc27a);
        y += 11;
        for (const [keys, what] of sec.rows) {
          let x = x0;
          // W A S D sit side by side; other alternatives get a slash between them
          const together = keys.join('') === 'WASD';
          keys.forEach((k, i) => {
            if (i && !together) { txt(this, x, y + 1, '/', 0x5a5448); x += 7; }
            x += this.cap(x, y, k) + (together ? 1 : 2);
          });
          txt(this, Math.max(x + 4, dx), y + 1, what, 0xc8bca0);
          y += 11;
        }
        y += 6;
      }
    }
    txt(this, WIDTH / 2, HEIGHT - 26, 'Pad: sticks move/aim, RT shoot, RB melee, A use, Y ability', 0x6a6458).setOrigin(0.5, 0);
    txt(this, WIDTH / 2, HEIGHT - 13, 'Click or ESC to go back', 0x8a8070).setOrigin(0.5, 0);
    const close = (): void => {
      audio.click();
      this.scene.stop();
      this.scene.resume(data.from);
    };
    this.time.delayedCall(150, () => {
      this.input.once('pointerdown', close);
      this.input.keyboard!.on('keydown', (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') close(); });
    });
  }

  /** A keycap: the key's name on a raised key. Returns its width. */
  private cap(x: number, y: number, label: string): number {
    const t = txt(this, 0, 0, label, 0x1c1a20);
    const w = Math.max(9, t.width + 6);
    this.add.rectangle(x, y + 1, w, 10, 0x6a6470).setOrigin(0);
    this.add.rectangle(x, y, w, 9, 0xd8d0c0).setOrigin(0);
    this.add.rectangle(x, y, w, 1, 0xf4ecdc).setOrigin(0);
    t.setPosition(x + Math.floor((w - t.width) / 2), y + 1).setDepth(1);
    return w;
  }
}
