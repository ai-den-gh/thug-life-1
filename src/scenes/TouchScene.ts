import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { txt } from '../systems/ui';
import { settings } from '../systems/settings';
import { tapKey, touch } from '../systems/touch';

const STICK_R = 30;
const KNOB_R = 13;

interface Stick { x: number; y: number; knob: Phaser.GameObjects.Arc; id: number | null }

/**
 * On-screen controls for phones and tablets, over the mission: a stick on the left to walk, a stick
 * on the right to aim (push past the middle to fire), and buttons for the rest. Buttons press the
 * player's own key bindings, so they work everywhere a key does.
 */
export class TouchScene extends Phaser.Scene {
  private left!: Stick;
  private right!: Stick;

  constructor() { super('Touch'); }

  create(): void {
    this.input.addPointer(3);
    touch.move = [0, 0]; touch.aim = null; touch.firing = false;
    const stick = (x: number, y: number, label: string): Stick => {
      this.add.circle(x, y, STICK_R, 0xffffff, 0.08).setStrokeStyle(1, 0xffffff, 0.35);
      txt(this, x, y + STICK_R + 3, label, 0xe8dcc0).setOrigin(0.5, 0).setAlpha(0.5);
      return { x, y, knob: this.add.circle(x, y, KNOB_R, 0xffffff, 0.3), id: null };
    };
    this.left = stick(52, HEIGHT - 62, 'MOVE');
    this.right = stick(WIDTH - 52, HEIGHT - 62, 'AIM / FIRE');
    const K = settings.keys;
    const button = (x: number, y: number, label: string, key: string): void => {
      const c = this.add.circle(x, y, 12, 0x15121a, 0.55).setStrokeStyle(1, 0xffb347, 0.7).setInteractive();
      txt(this, x, y - 3, label, 0xffb347).setOrigin(0.5, 0);
      c.on('pointerdown', () => { c.setFillStyle(0xffb347, 0.5); tapKey(key); });
      c.on('pointerup', () => c.setFillStyle(0x15121a, 0.55));
      c.on('pointerout', () => c.setFillStyle(0x15121a, 0.55));
    };
    // a fan of buttons around the right stick, and the menu ones up top
    const bx = WIDTH - 52, by = HEIGHT - 62;
    [['USE', K.use], ['HIT', K.melee], ['RLD', K.reload], ['Q', K.ability], ['MED', K.medkit], ['GUN', K.swap]].forEach(([l, k], i) => {
      const a = Math.PI + 0.15 + i * 0.32;
      button(bx + Math.cos(a) * 62, by + Math.sin(a) * 62 + 6, l, k);
    });
    button(WIDTH - 18, 100, 'II', 'ESC');
    button(WIDTH - 46, 100, 'MAP', K.map);
    button(WIDTH - 74, 100, 'TAB', 'TAB');

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (over.length) return; // a button
      const s = p.x < WIDTH / 2 ? this.left : this.right;
      if (s.id === null && Phaser.Math.Distance.Between(p.x, p.y, s.x, s.y) < STICK_R * 2.2) { s.id = p.id; this.drag(s, p); }
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.id === this.left.id) this.drag(this.left, p);
      if (p.id === this.right.id) this.drag(this.right, p);
    });
    const release = (p: Phaser.Input.Pointer): void => {
      for (const s of [this.left, this.right]) {
        if (p.id !== s.id) continue;
        s.id = null;
        s.knob.setPosition(s.x, s.y);
        if (s === this.left) touch.move = [0, 0];
        else { touch.aim = null; touch.firing = false; }
      }
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.events.once('shutdown', () => { touch.move = [0, 0]; touch.aim = null; touch.firing = false; });
  }

  private drag(s: Stick, p: Phaser.Input.Pointer): void {
    const dx = p.x - s.x, dy = p.y - s.y;
    const d = Math.hypot(dx, dy);
    const k = d > STICK_R ? STICK_R / d : 1;
    s.knob.setPosition(s.x + dx * k, s.y + dy * k);
    const n = Math.min(1, d / STICK_R);
    if (s === this.left) touch.move = d < 4 ? [0, 0] : [(dx / d) * n, (dy / d) * n];
    else {
      touch.aim = d < 4 ? touch.aim : Math.atan2(dy, dx);
      touch.firing = n > 0.6;
    }
  }
}
