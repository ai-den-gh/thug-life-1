import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { txt } from '../systems/ui';
import { session } from '../systems/session';
import { audio } from '../systems/audio';
import { getChapter } from '../core/flow';

/** Spinning newspaper headline, then a tearing calendar page, then the chapter title. */
export class ChapterCardScene extends Phaser.Scene {
  private done = false;
  constructor() { super('ChapterCard'); }

  create(data: { chapter: string }): void {
    this.done = false;
    const ch = getChapter(data.chapter);
    audio.playTheme(null);
    audio.rain(false);
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c).setOrigin(0);
    const timeline: [number, () => void][] = [];
    let t = 0;

    // Newspaper
    const paper = this.add.container(WIDTH / 2, HEIGHT / 2).setScale(0.02).setVisible(false);
    paper.add(this.add.rectangle(0, 0, 300, 180, 0xe8dcc0).setStrokeStyle(2, 0x8a8070));
    paper.add(txt(this, -135, -82, 'THE ASHBY EVENING STAR', 0x15131a, 2));
    paper.add(this.add.rectangle(0, -60, 280, 1, 0x15131a));
    paper.add(txt(this, -135, -56, `${ch.date.toUpperCase()}  -  FIVE CENTS  -  FINAL EDITION`, 0x4a4436));
    paper.add(txt(this, -135, -42, ch.headline ?? ch.title.toUpperCase(), 0x15131a, 2).setMaxWidth(270));
    paper.add(txt(this, -135, 4, ch.subhead ?? '', 0x4a4436).setMaxWidth(270));
    for (let col = 0; col < 3; col++) for (let ln = 0; ln < 9; ln++) {
      paper.add(this.add.rectangle(-135 + col * 92, 22 + ln * 6, 80 - ((ln * 7 + col * 3) % 20), 2, 0x9a9080).setOrigin(0));
    }
    timeline.push([t, () => {
      paper.setVisible(true);
      audio.whoosh();
      this.tweens.add({ targets: paper, scale: 1, angle: 720 + 3, duration: 1200, ease: 'Cubic.out' });
    }]);
    t += 3600;
    timeline.push([t, () => this.tweens.add({ targets: paper, x: -200, angle: -20, duration: 450, ease: 'Cubic.in' })]);
    t += 500;

    // Calendar page with title beneath
    const title = this.add.container(WIDTH / 2, HEIGHT / 2).setAlpha(0);
    const label = ch.id === 'P' ? 'PROLOGUE' : ch.id === 'E' ? 'EPILOGUE' : `CHAPTER ${ch.id}`;
    title.add(txt(this, -label.length * 6, -26, label, 0x8a8070, 2));
    title.add(txt(this, -ch.title.length * 9, -4, ch.title.toUpperCase(), 0xe8dcc0, 3));
    title.add(txt(this, -ch.date.length * 3, 26, ch.date, 0xffb347));

    const half = (side: -1 | 1): Phaser.GameObjects.Container => {
      const c = this.add.container(WIDTH / 2, HEIGHT / 2);
      const g = this.add.graphics();
      g.fillStyle(0xf2ece0);
      const pts: Phaser.Math.Vector2[] = [];
      pts.push(new Phaser.Math.Vector2(side * 70, -85), new Phaser.Math.Vector2(0, -85));
      for (let y = -85; y <= 85; y += 10) pts.push(new Phaser.Math.Vector2((y / 10) % 2 === 0 ? 3 * side : -3 * side, y));
      pts.push(new Phaser.Math.Vector2(side * 70, 85));
      g.fillPoints(pts, true);
      g.fillStyle(0xa02a22);
      g.fillRect(side < 0 ? -70 : 0, -85, 70, 30);
      c.add(g);
      const mask = this.make.graphics({}, false);
      mask.fillStyle(0xffffff);
      mask.fillPoints(pts.map((p) => new Phaser.Math.Vector2(p.x + WIDTH / 2, p.y + HEIGHT / 2)), true);
      const content = this.add.container(0, 0);
      content.add(txt(this, -((ch.month ?? '').length * 6), -78, ch.month ?? '', 0xf2ece0, 2));
      const day = String(ch.day ?? '');
      content.add(txt(this, -day.length * 18, -40, day, 0x15131a, 6));
      content.add(txt(this, -12, 34, String(ch.year ?? ''), 0x4a4436));
      content.add(txt(this, -60, 58, ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'][new Date(`${ch.month} ${ch.day}, ${ch.year}`).getDay()] ?? '', 0x8a8070));
      content.setMask(mask.createGeometryMask());
      c.add(content);
      return c;
    };
    const left = half(-1).setVisible(false);
    const right = half(1).setVisible(false);
    timeline.push([t, () => { left.setVisible(true); right.setVisible(true); }]);
    t += 1500;
    timeline.push([t, () => {
      audio.tear();
      this.tweens.add({ targets: left, x: WIDTH / 2 - 60, y: HEIGHT + 140, angle: -35, duration: 900, ease: 'Quad.in' });
      this.tweens.add({ targets: right, x: WIDTH / 2 + 60, y: HEIGHT + 160, angle: 40, duration: 1000, ease: 'Quad.in' });
      this.tweens.add({ targets: title, alpha: 1, duration: 700, delay: 300 });
    }]);
    t += 3400;
    timeline.push([t, () => this.finish()]);

    for (const [at, fn] of timeline) this.time.delayedCall(at, fn);
    txt(this, WIDTH - 80, HEIGHT - 12, 'click to skip', 0x3a3630);
    this.input.on('pointerdown', () => this.finish());
    this.input.keyboard!.on('keydown-ENTER', () => this.finish());
    this.input.keyboard!.on('keydown-SPACE', () => this.finish());
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.cameras.main.fadeOut(300);
    this.cameras.main.once('camerafadeoutcomplete', () => session.runStep(this));
  }
}
