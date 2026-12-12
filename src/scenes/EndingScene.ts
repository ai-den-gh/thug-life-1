import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { session } from '../systems/session';
import { audio } from '../systems/audio';
import { txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import { castLook, charKey, makeCharacter } from '../systems/textures';
import { moSurvives, resolveEnding, type EndingId } from '../core/endings';
import endings from '../data/endings.json';

interface Panel { art: string; lines: string[]; year?: string }
interface Ending { title: string; theme: string; panels: Panel[] }

const ART_H = 186;

/** Illustrated epilogue: resolves the ending, plays its panels, then credits. */
export class EndingScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;

  constructor() { super('Ending'); }

  create(): void {
    const id: EndingId = resolveEnding(session.state);
    session.setFlag(`ENDING_${id}`);
    const e = (endings as Record<string, Ending>)[id];
    audio.rain(false);
    audio.playTheme(e.theme);
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c).setOrigin(0);
    this.layer = this.add.container(0, 0);
    void this.play(id, e);
  }

  private wait(ms: number): Promise<void> { return new Promise((r) => this.time.delayedCall(ms, r)); }

  private click(): Promise<void> {
    return new Promise((r) => {
      this.time.delayedCall(300, () => {
        const go = (): void => { this.input.off('pointerdown', go); this.input.keyboard?.off('keydown', go); r(); };
        this.input.on('pointerdown', go);
        this.input.keyboard?.on('keydown', go);
      });
    });
  }

  private async play(id: EndingId, e: Ending): Promise<void> {
    const cam = this.cameras.main;
    const t1 = txt(this, WIDTH / 2, 110, 'ENDING', 0x8a8070, 2).setOrigin(0.5);
    const t2 = txt(this, WIDTH / 2, 136, e.title, 0xe8dcc0, 3).setOrigin(0.5);
    const t3 = txt(this, WIDTH / 2, 168, moSurvives(id) ? 'All three of them made it.' : 'Marco "Mo" Rossi  1919 - 1941', 0xd8343a).setOrigin(0.5);
    cam.fadeIn(1200);
    await this.click();
    [t1, t2, t3].forEach((t) => t.destroy());
    for (const p of e.panels) {
      this.layer.removeAll(true);
      cam.fadeIn(600);
      this.drawArt(p.art);
      if (p.year) this.layer.add(txt(this, 12, 10, p.year, 0xffb347, 3));
      const box = this.add.rectangle(0, ART_H, WIDTH, HEIGHT - ART_H, 0x0e0c12).setOrigin(0);
      this.layer.add(box);
      for (const l of p.lines) {
        const t = txt(this, 14, ART_H + 10, '', 0xe8dcc0).setMaxWidth(WIDTH - 28);
        this.layer.add(t);
        const full = sanitize(l);
        for (let i = 0; i <= full.length; i += 2) { t.setText(full.slice(0, i)); await this.wait(16); }
        t.setText(full);
        await this.click();
        t.destroy();
      }
      cam.fadeOut(500);
      await this.wait(550);
    }
    await this.credits();
  }

  private async credits(): Promise<void> {
    this.layer.removeAll(true);
    this.cameras.main.fadeIn(800);
    const lines = ['THUG LIFE 1', '', 'Port Ashby, 1939 - 1946', '', 'Desmond "Dez" Carter', 'Marco "Mo" Rossi', 'Julian Price', '', 'Deaths are permanent.', 'There are four other endings.', '', 'Thanks for playing.'];
    const c = this.add.container(0, HEIGHT);
    lines.forEach((l, i) => c.add(txt(this, WIDTH / 2, i * 18, l, i === 0 ? 0xe8dcc0 : 0xa89c84, i === 0 ? 3 : 1).setOrigin(0.5, 0)));
    this.tweens.add({ targets: c, y: 40, duration: 9000 });
    await this.wait(9500);
    await this.click();
    session.markGameComplete();
    session.goto(this, 'Title', {});
  }

  // ---------------- illustrations ----------------
  private person(id: string, x: number, y: number, flip = false, opts: { lie?: boolean; tint?: number; scale?: number } = {}): void {
    let key = charKey(id);
    if (!this.textures.exists(key)) {
      const look = castLook(id);
      key = `char_cast_${id}`;
      if (look) makeCharacter(this, key, look);
    }
    const s = (opts.scale ?? 1) * 2;
    const img = this.add.image(x, y, key, 0).setScale(s).setOrigin(0.5, 1).setFlipX(flip);
    if (opts.lie) img.setRotation(Math.PI / 2).setOrigin(0.5, 0.5);
    if (opts.tint) img.setTint(opts.tint);
    this.layer.add(img);
  }

  private sky(top: number, bottom: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(top), Phaser.Display.Color.ValueToColor(bottom), steps, i);
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).fillRect(0, (ART_H / steps) * i, WIDTH, ART_H / steps + 1);
    }
    this.layer.add(g);
    return g;
  }

  private skyline(g: Phaser.GameObjects.Graphics, base: number, color: number, lit = true): void {
    let x = 0;
    while (x < WIDTH) {
      const w = 14 + ((x * 7) % 22);
      const h = 30 + ((x * 13) % 60);
      g.fillStyle(color).fillRect(x, base - h, w, h);
      if (lit) for (let k = 0; k < 4; k++) if ((x + k * 3) % 5 === 0) g.fillStyle(0xffd070).fillRect(x + 3 + k * 3, base - h + 6 + k * 7, 2, 3);
      x += w + 2;
    }
  }

  private drawArt(key: string): void {
    const L = this.layer;
    const R = (x: number, y: number, w: number, h: number, c: number): void => { L.add(this.add.rectangle(x, y, w, h, c).setOrigin(0)); };
    switch (key) {
      case 'train': {
        const g = this.sky(0x1a1a3a, 0x5a4a6a);
        this.skyline(g, 120, 0x22203a);
        R(0, 120, WIDTH, 66, 0x5a5650); R(0, 150, WIDTH, 4, 0x3a3a44); R(0, 168, WIDTH, 4, 0x3a3a44);
        for (let i = 0; i < 3; i++) { R(160 + i * 104, 96, 100, 60, i === 0 ? 0x2a2a34 : 0x6a2a30); for (let w = 0; w < 4; w++) R(170 + i * 104 + w * 22, 104, 14, 12, 0xffd890); }
        R(100, 110, 60, 46, 0x1c1622); R(110, 80, 14, 30, 0x1c1622);
        this.person('mo', 236, 126, false, { scale: 0.6 });
        this.person('dez', 60, 176, false); this.person('julian', 110, 176, false);
        break;
      }
      case 'casino_fbi': {
        this.sky(0x2a1018, 0x6a2030);
        R(0, 40, WIDTH, 146, 0x8a1e2e); R(140, 40, 200, 110, 0x3a1a10); R(150, 50, 180, 100, 0xf0c040); R(160, 60, 160, 90, 0x2a1418);
        L.add(txt(this, 170, 46, 'LAKESHORE CASINO', 0x8a1e2e));
        this.person('dez', 200, 176); this.person('julian', 270, 176);
        ['fbi', 'haines', 'fbi'].forEach((f, i) => this.person(f, 90 + i * 48 + (i > 1 ? 230 : 0), 180, i > 1));
        break;
      }
      case 'roof': {
        const g = this.sky(0xf0a040, 0xd85a50);
        L.add(this.add.circle(360, 120, 34, 0xffe0a0));
        R(0, 130, WIDTH, 30, 0x2a5a8a);
        this.skyline(g, 140, 0x5a2a30, false);
        R(40, 140, 400, 46, 0x8a4a2c); R(40, 140, 400, 4, 0xc8783a);
        L.add(txt(this, 140, 158, 'CARTER & PRICE MOTORS', 0xf4ecdc));
        this.person('julian', 170, 142); this.person('dez', 240, 142); this.person('mo', 310, 142, true);
        this.person('lucy', 120, 142, false, { scale: 0.8 });
        break;
      }
      case 'stairwell': {
        this.sky(0x0e0c12, 0x2a1a1a);
        for (let i = 0; i < 8; i++) R(60 + i * 30, 160 - i * 16, 120, 16, 0x5a3a2a);
        this.person('mo', 300, 170, true);
        L.add(this.add.circle(300, 120, 50, 0xffa030, 0.15));
        break;
      }
      case 'freighter': {
        this.sky(0x6a7a9a, 0xc8b8a8);
        R(0, 120, WIDTH, 66, 0x2a5a8a);
        R(120, 90, 240, 40, 0x3a3a44); R(300, 60, 40, 32, 0xe8e0d0); R(312, 40, 12, 22, 0x8a2a20);
        this.person('julian', 200, 92, true, { scale: 0.5 });
        break;
      }
      case 'letter': {
        R(0, 0, WIDTH, ART_H, 0x5a3a22);
        L.add(this.add.rectangle(240, 92, 260, 150, 0xf4f0e8).setAngle(-3));
        L.add(this.add.rectangle(180, 90, 110, 120, 0xd8c8a0).setAngle(4));
        this.person('mo', 180, 140, false, { tint: 0xd8b888, scale: 0.9 });
        L.add(txt(this, 250, 110, "I'm sorry. I am.", 0x3a2a1a));
        break;
      }
      case 'nicky': {
        this.sky(0x2a1018, 0x6a2030);
        R(0, 120, WIDTH, 66, 0x8a1e2e);
        this.person('nicky', 140, 170);
        this.person('mo', 300, 172, false, { lie: true });
        break;
      }
      case 'table_full':
      case 'table': {
        R(0, 0, WIDTH, ART_H, 0x2a1418);
        R(40, 110, 400, 40, 0xf0e8d8); R(40, 146, 400, 6, 0x7a4a28);
        if (key === 'table_full') { for (let i = 0; i < 5; i++) this.person('patron', 90 + i * 70, 116, i % 2 === 0); }
        this.person('dez', 440, 130, true);
        for (let i = 0; i < 6; i++) L.add(this.add.circle(80 + i * 65, 100, 4, 0xffd070));
        break;
      }
      case 'raid': {
        this.sky(0x101018, 0x2a2a3a);
        R(0, 120, WIDTH, 66, 0x3a3a44);
        this.person('fbi', 80, 176); this.person('ferro', 400, 176, true); this.person('mo', 240, 178, false, { lie: true });
        for (let i = 0; i < 6; i++) L.add(this.add.circle(120 + i * 50, 110 + (i % 2) * 20, 6, 0xffe080, 0.8));
        break;
      }
      case 'courtroom': {
        R(0, 0, WIDTH, ART_H, 0x6a4024); R(0, 120, WIDTH, 66, 0x8a5430); R(180, 40, 120, 80, 0x4a2a18);
        this.person('julian', 240, 120); this.person('dez', 100, 176, false); this.person('brennan', 400, 176, true);
        break;
      }
      case 'arizona': {
        this.sky(0x6aa8e0, 0xf0c890);
        R(0, 130, WIDTH, 56, 0xd8a060);
        L.add(this.add.circle(400, 50, 22, 0xfff0b0));
        R(80, 90, 10, 50, 0x3a8a4a); R(70, 100, 8, 20, 0x3a8a4a); R(90, 106, 8, 16, 0x3a8a4a);
        this.person('julian', 240, 176);
        break;
      }
      case 'shotgun': {
        this.sky(0x2a1018, 0x5a1a24);
        R(0, 120, WIDTH, 66, 0x8a1e2e);
        R(330, 70, 40, 30, 0x5a3a22); R(334, 74, 18, 20, 0xc9a050);
        this.person('dez', 190, 176, false);
        this.person('mo', 250, 178, false, { lie: true });
        break;
      }
      case 'beach': {
        this.sky(0x8ac8f0, 0xd8f0ff);
        R(0, 100, WIDTH, 40, 0x3a8ac8); R(0, 140, WIDTH, 46, 0xf0d8a0);
        L.add(this.add.circle(80, 40, 20, 0xfff0b0));
        R(200, 160, 50, 20, 0xe04050);
        this.person('dez', 180, 176); this.person('lucy', 270, 176, true, { scale: 0.8 });
        break;
      }
      default:
        this.sky(0x15131a, 0x2a2630);
    }
  }
}
