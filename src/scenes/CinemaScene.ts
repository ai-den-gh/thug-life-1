import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { txt, type Txt } from '../systems/ui';

/**
 * Letterbox bars and captions for in-mission cutscenes. A scene of its own so the mission camera can
 * zoom without dragging the bars and text along with it.
 */
export class CinemaScene extends Phaser.Scene {
  private top!: Phaser.GameObjects.Rectangle;
  private bottom!: Phaser.GameObjects.Rectangle;
  private size = { h: 0 };
  private texts: Txt[] = [];

  constructor() { super('Cinema'); }

  create(): void {
    this.size = { h: 0 };
    this.texts = [];
    this.top = this.add.rectangle(0, 0, WIDTH, 0, 0x000000).setOrigin(0, 0);
    this.bottom = this.add.rectangle(0, HEIGHT, WIDTH, 0, 0x000000).setOrigin(0, 0);
  }

  /** Slide the bars in (30px each) or out. */
  bars(on: boolean, ms: number): Promise<void> {
    return new Promise((res) => {
      this.tweens.killTweensOf(this.size);
      this.tweens.add({
        targets: this.size, h: on ? 30 : 0, duration: ms, ease: 'Quad.easeOut',
        onUpdate: () => this.layout(),
        onComplete: () => { this.layout(); res(); },
      });
    });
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
