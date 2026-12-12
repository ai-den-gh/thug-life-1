import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { session } from '../systems/session';
import { audio } from '../systems/audio';
import { txt, type Txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import { finishOverlay, type OverlayData } from './overlay';
import boards from '../data/corkboard.json';

interface Clue { id: string; title: string; text: string }
interface Link { a: string; b: string; text: string }

/** Investigation: link clue cards with red string to reach the conclusion. */
export class CorkboardScene extends Phaser.Scene {
  constructor() { super('Corkboard'); }

  create(data: OverlayData): void {
    const b = (boards as Record<string, { title: string; intro: string; clues: Clue[]; links: Link[]; conclusion: string; doneFlag: string }>)[data.id ?? 'ch10'];
    this.cameras.main.fadeIn(400);
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x6a4024).setOrigin(0);
    this.add.rectangle(8, 8, WIDTH - 16, HEIGHT - 16, 0xc89858).setOrigin(0);
    for (let i = 0; i < 300; i++) this.add.rectangle(10 + Math.random() * (WIDTH - 20), 10 + Math.random() * (HEIGHT - 20), 1, 1, 0xa87838);
    txt(this, 16, 14, b.title, 0x3a1a10, 2);
    txt(this, 16, 30, b.intro, 0x5a3018);
    const strings = this.add.graphics();
    const found = new Set<number>();
    const cards = new Map<string, Phaser.GameObjects.Container>();
    const notes: Txt[] = [];
    let sel: string | null = null;
    const pos = [[20, 50], [180, 46], [340, 52], [24, 140], [182, 136], [340, 142]];
    b.clues.forEach((c, i) => {
      const have = session.flag(c.id);
      const [x, y] = pos[i % pos.length];
      const card = this.add.container(x, y);
      const bg = this.add.rectangle(0, 0, 118, 74, have ? 0xf4f0e8 : 0xb8a888).setOrigin(0).setStrokeStyle(1, 0x5a3018);
      card.add(bg);
      card.add(this.add.circle(59, 4, 3, 0xd8343a));
      card.add(txt(this, 5, 9, have ? c.title.toUpperCase() : '???', 0x3a1a10).setMaxWidth(110));
      card.add(txt(this, 5, 22, have ? c.text : 'Not found yet.', 0x5a4a3a).setMaxWidth(110));
      card.setAngle(Phaser.Math.Between(-3, 3));
      if (have) {
        bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
          audio.click();
          if (!sel) { sel = c.id; bg.setStrokeStyle(2, 0xd8343a); return; }
          if (sel === c.id) { sel = null; bg.setStrokeStyle(1, 0x5a3018); return; }
          const li = b.links.findIndex((l) => (l.a === sel && l.b === c.id) || (l.b === sel && l.a === c.id));
          const prev = cards.get(sel)!;
          (prev.list[0] as Phaser.GameObjects.Rectangle).setStrokeStyle(1, 0x5a3018);
          sel = null;
          if (li < 0) { notes.push(txt(this, 16, HEIGHT - 26, "Dez: \"No. Those don't connect.\"", 0x3a1a10)); this.time.delayedCall(1500, () => notes.pop()?.destroy()); audio.empty(); return; }
          if (found.has(li)) return;
          found.add(li);
          audio.pickup();
          const l = b.links[li];
          const ca = cards.get(l.a)!;
          const cb = cards.get(l.b)!;
          strings.lineStyle(2, 0xd8343a).lineBetween(ca.x + 59, ca.y + 4, cb.x + 59, cb.y + 4);
          notes.forEach((n) => n.destroy());
          notes.length = 0;
          notes.push(txt(this, 16, HEIGHT - 26, l.text, 0x3a1a10).setMaxWidth(WIDTH - 32));
          if (found.size === b.links.length) this.conclude(b.conclusion, b.doneFlag, data);
        });
      }
      cards.set(c.id, card);
    });
    strings.setDepth(10);
  }

  private conclude(text: string, flag: string, data: OverlayData): void {
    this.time.delayedCall(1600, () => {
      const box = this.add.rectangle(WIDTH / 2, HEIGHT / 2, 360, 70, 0x0e0c12, 0.95).setStrokeStyle(2, 0xd8343a).setDepth(20);
      txt(this, WIDTH / 2 - 170, HEIGHT / 2 - 26, sanitize(text), 0xe8dcc0).setMaxWidth(340).setDepth(21);
      txt(this, WIDTH / 2 - 40, HEIGHT / 2 + 20, '[ click ]', 0xffb347).setDepth(21);
      audio.siren();
      session.setFlag(flag);
      void box;
      this.time.delayedCall(800, () => this.input.once('pointerdown', () => finishOverlay(this, data)));
    });
  }
}
