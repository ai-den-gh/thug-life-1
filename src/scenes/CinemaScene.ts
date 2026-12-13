import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { txt, type Txt } from '../systems/ui';
import { audio } from '../systems/audio';

/**
 * Letterbox bars and captions for in-mission cutscenes. A scene of its own so the mission camera can
 * zoom without dragging the bars and text along with it.
 */
export class CinemaScene extends Phaser.Scene {
  private top!: Phaser.GameObjects.Rectangle;
  private bottom!: Phaser.GameObjects.Rectangle;
  private size = { h: 0 };
  private texts: Txt[] = [];
  /** The film look while the bars are up: grain, darkened corners and dust drifting past the lens. */
  private grain!: Phaser.GameObjects.TileSprite;
  private vignette!: Phaser.GameObjects.Image;
  private dust: Phaser.GameObjects.Rectangle[] = [];
  private filmOn = false;

  constructor() { super('Cinema'); }

  create(): void {
    this.size = { h: 0 };
    this.texts = [];
    this.filmOn = false;
    if (!this.textures.exists('cin_grain')) {
      const c = document.createElement('canvas');
      c.width = 96; c.height = 96;
      const x = c.getContext('2d')!;
      for (let i = 0; i < 900; i++) {
        const v = Math.random() < 0.5 ? 255 : 0;
        x.fillStyle = `rgba(${v},${v},${v},${0.05 + Math.random() * 0.1})`;
        x.fillRect(Math.floor(Math.random() * 96), Math.floor(Math.random() * 96), 1, 1);
      }
      this.textures.addCanvas('cin_grain', c);
    }
    if (!this.textures.exists('cin_vig')) {
      const c = document.createElement('canvas');
      c.width = WIDTH; c.height = HEIGHT;
      const x = c.getContext('2d')!;
      const g = x.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.35, WIDTH / 2, HEIGHT / 2, WIDTH * 0.62);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.55)');
      x.fillStyle = g;
      x.fillRect(0, 0, WIDTH, HEIGHT);
      this.textures.addCanvas('cin_vig', c);
    }
    this.vignette = this.add.image(0, 0, 'cin_vig').setOrigin(0).setAlpha(0);
    this.grain = this.add.tileSprite(0, 0, WIDTH, HEIGHT, 'cin_grain').setOrigin(0).setAlpha(0);
    this.dust = Array.from({ length: 14 }, () => this.add.rectangle(Math.random() * WIDTH, Math.random() * HEIGHT, 1, 1, 0xfff4d8, 0.5).setAlpha(0));
    this.top = this.add.rectangle(0, 0, WIDTH, 0, 0x000000).setOrigin(0, 0);
    this.bottom = this.add.rectangle(0, HEIGHT, WIDTH, 0, 0x000000).setOrigin(0, 0);
  }

  /** Slide the bars in (30px each) or out; the film look comes and goes with them. */
  bars(on: boolean, ms: number): Promise<void> {
    this.filmOn = on;
    this.tweens.add({ targets: [this.grain, this.vignette], alpha: on ? 1 : 0, duration: ms });
    this.dust.forEach((d) => this.tweens.add({ targets: d, alpha: on ? 0.25 + Math.random() * 0.4 : 0, duration: ms }));
    return new Promise((res) => {
      this.tweens.killTweensOf(this.size);
      this.tweens.add({
        targets: this.size, h: on ? 30 : 0, duration: ms, ease: 'Quad.easeOut',
        onUpdate: () => this.layout(),
        onComplete: () => { this.layout(); res(); },
      });
    });
  }

  update(time: number, delta: number): void {
    if (!this.filmOn && this.grain.alpha === 0) return;
    // grain jitters every frame; dust drifts slowly and wraps
    this.grain.setTilePosition(Math.floor(Math.random() * 96), Math.floor(Math.random() * 96));
    this.dust.forEach((d, i) => {
      d.x += Math.sin(time / 900 + i) * 0.05 + 0.08 * (i % 3 === 0 ? -1 : 1) * delta / 16;
      d.y += (0.06 + (i % 4) * 0.03) * delta / 16;
      if (d.y > HEIGHT) { d.y = 0; d.x = Math.random() * WIDTH; }
      if (d.x < 0) d.x = WIDTH; else if (d.x > WIDTH) d.x = 0;
    });
    // now and then a scratch flickers down the frame
    if (Math.random() < 0.012) {
      const sc = this.add.rectangle(Math.random() * WIDTH, 0, 1, HEIGHT, 0xffffff, 0.12).setOrigin(0);
      this.time.delayedCall(60 + Math.random() * 80, () => sc.destroy());
    }
  }

  /** Speed lines rushing in from the edges: the cut to the shot. */
  speedLines(ms: number): void {
    const g = this.add.graphics();
    for (let i = 0; i < 26; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r0 = 90 + Math.random() * 60;
      const r1 = 300;
      g.lineStyle(1 + Math.round(Math.random()), 0xffffff, 0.5 + Math.random() * 0.4);
      g.lineBetween(WIDTH / 2 + Math.cos(ang) * r0, HEIGHT / 2 + Math.sin(ang) * r0, WIDTH / 2 + Math.cos(ang) * r1, HEIGHT / 2 + Math.sin(ang) * r1);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: ms, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
  }

  /** A caption typed out a letter at a time, ticking like a teletype. */
  typeCaption(x: number, y: number, s: string, color: number, scale = 1, msPerChar = 38): Txt {
    const t = this.caption(x, y, s, color, scale);
    const right = x >= 0 && x + t.width > WIDTH - 4;
    t.setText('');
    let n = 0;
    const ev = this.time.addEvent({
      delay: msPerChar, repeat: s.length - 1, callback: () => {
        if (!t.active) { ev.remove(); return; }
        n++;
        t.setText(s.slice(0, n));
        if (right) t.setX(WIDTH - 12 - t.width);
        if (s[n - 1] !== ' ' && n % 2 === 0) audio.click();
      },
    });
    return t;
  }

  private layout(): void {
    const h = Math.round(this.size.h);
    this.top.setSize(WIDTH, h);
    this.bottom.setSize(WIDTH, h).setY(HEIGHT - h);
  }

  /** A line of text; x < 0 centres it. */
  caption(x: number, y: number, s: string, color: number, scale = 1): Txt {
    const t = txt(this, Math.max(0, x), y, s, color, scale);
    if (x < 0) t.setX(Math.round(WIDTH / 2 - t.width / 2));
    this.texts.push(t);
    return t;
  }

  clearCaptions(): void {
    this.texts.forEach((t) => t.destroy());
    this.texts = [];
  }
}
