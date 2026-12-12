import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { session } from '../systems/session';
import { cloud } from '../systems/cloud';
import { audio } from '../systems/audio';
import { txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import { castLook, charKey, makeCharacter } from '../systems/textures';
import { heldWeaponKey } from '../systems/sprites';
import { moSurvives, resolveEnding, type EndingId } from '../core/endings';
import endings from '../data/endings.json';

interface Panel { art: string; lines: string[]; year?: string }
interface Ending { title: string; theme: string; panels: Panel[] }

const ART_H = 186;

/** Illustrated epilogue: resolves the ending, plays its panels, then credits. */
export class EndingScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  /** The illustration of the current panel (under the text box), slowly pushed in on. */
  private art!: Phaser.GameObjects.Container;
  /** Repeating effects of the current panel (smoke, flashes, flicker); cleared between panels. */
  private loops: Phaser.Time.TimerEvent[] = [];

  constructor() { super('Ending'); }

  create(): void {
    const id: EndingId = resolveEnding(session.state);
    session.setFlag(`ENDING_${id}`);
    void cloud.recordEnding(id);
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
      this.clearPanel();
      cam.fadeIn(600);
      this.art = this.add.container(0, 0);
      this.layer.add(this.art);
      this.drawArt(p.art);
      // a slow push-in on the picture for as long as the panel is up
      const push = { s: 1 };
      this.tweens.add({ targets: push, s: 1.08, duration: 14000, ease: 'Sine.easeInOut',
        onUpdate: () => this.art.setScale(push.s).setPosition(-(push.s - 1) * WIDTH / 2, -(push.s - 1) * ART_H / 2) });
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

  private clearPanel(): void {
    this.tweens.killAll();
    this.loops.forEach((t) => t.remove());
    this.loops = [];
    this.layer.removeAll(true);
  }

  private async credits(): Promise<void> {
    this.clearPanel();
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
  private person(id: string, x: number, y: number, flip = false, opts: { lie?: boolean; tint?: number; scale?: number } = {}): Phaser.GameObjects.Sprite {
    let key = charKey(id);
    if (!this.textures.exists(key)) {
      const look = castLook(id);
      key = `char_cast_${id}`;
      if (look) makeCharacter(this, key, look);
    }
    const s = (opts.scale ?? 1) * 2;
    const img = this.add.sprite(x, y, key, 0).setScale(s).setOrigin(0.5, 1).setFlipX(flip);
    if (opts.lie) img.setRotation(Math.PI / 2).setOrigin(0.5, 0.5);
    if (opts.tint) img.setTint(opts.tint);
    this.art.add(img);
    // breathing: a one-pixel bob, out of step from person to person
    if (!opts.lie) this.tweens.add({ targets: img, scaleY: s * 1.025, duration: 900 + ((x * 7) % 400), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return img;
  }

  // ---------------- motion ----------------
  private every(ms: number, fn: () => void): void {
    this.loops.push(this.time.addEvent({ delay: ms, loop: true, callback: fn }));
  }

  /** Walk someone from where they stand to x, with their walk cycle, then stand. */
  private walkTo(p: Phaser.GameObjects.Sprite, x: number, ms: number, delay = 0, y?: number, scale?: number): void {
    const anim = p.texture.key + '_walk';
    this.time.delayedCall(delay, () => {
      if (!p.active) return;
      p.setFlipX(x < p.x);
      if (this.anims.exists(anim)) p.play(anim);
      this.tweens.add({ targets: p, x, ...(y !== undefined ? { y } : {}), ...(scale !== undefined ? { scaleX: scale, scaleY: scale } : {}), duration: ms, ease: 'Linear',
        onComplete: () => { if (p.active) { p.stop(); p.setFrame(0); } } });
    });
  }

  /** Puffs of smoke (or steam) rising from a point and fading. */
  private smoke(x: number, y: number, color = 0xb8b0b8, every = 420): void {
    this.every(every, () => {
      const c = this.add.circle(x, y, 4 + Math.random() * 3, color, 0.6);
      this.art.add(c);
      this.tweens.add({ targets: c, y: y - 40 - Math.random() * 20, x: x + 10 + Math.random() * 14, scale: 2.4, alpha: 0, duration: 2200, onComplete: () => c.destroy() });
    });
  }

  /** Rain over the picture. */
  private rain(heavy = 1): void {
    this.every(30, () => {
      for (let k = 0; k < heavy * 2; k++) {
        const d = this.add.rectangle(Math.random() * (WIDTH + 60), -8, 1, 7, 0xaabedc, 0.55).setAngle(12);
        this.art.add(d);
        this.tweens.add({ targets: d, y: ART_H, x: d.x - 40, duration: 520, onComplete: () => d.destroy() });
      }
    });
  }

  /** A light that flickers: the object's alpha jumps around its base. */
  private flicker(o: Phaser.GameObjects.Shape | Phaser.GameObjects.Graphics, base: number, spread: number, ms = 90): void {
    this.every(ms, () => { if (o.active) o.setAlpha(Math.max(0, base + (Math.random() - 0.5) * 2 * spread)); });
  }

  /**
   * A gun coming up, slowly, from pointing at the floor to the aim, a held beat, then the shots:
   * muzzle flash, a white flash over the picture, a kick, smoke, and the camera shaking.
   */
  private gunUp(p: Phaser.GameObjects.Sprite, weapon: string, aim: number, o: { delay?: number; raise?: number; hold?: number; shots?: number; every?: number; sound?: 'pistol' | 'smg' | 'shotgun' | 'rifle'; onShot?: (i: number) => void } = {}): void {
    const face = p.flipX ? -1 : 1;
    const key = heldWeaponKey(this, weapon) ?? 'gun';
    const h = p.displayHeight;
    const hx = p.x + face * p.displayWidth * 0.14;
    const hy = p.y - h * 0.36;
    const g = this.add.image(hx, hy, key).setOrigin(0.3, 0.45).setScale(p.scaleX).setFlipY(face < 0).setAlpha(0);
    this.art.add(g);
    // lowered: muzzle toward the floor in front of them
    g.setRotation(face > 0 ? 1.3 : Math.PI - 1.3);
    const target = face > 0 ? aim : Math.PI - aim;
    const delay = o.delay ?? 600;
    const raise = o.raise ?? 2600;
    this.time.delayedCall(delay, () => {
      if (!g.active) return;
      g.setAlpha(1);
      this.tweens.add({ targets: g, rotation: target, duration: raise, ease: 'Sine.easeInOut' });
      const shots = o.shots ?? 1;
      for (let i = 0; i < shots; i++) {
        this.time.delayedCall(raise + (o.hold ?? 900) + i * (o.every ?? 260), () => {
          if (!g.active) return;
          const len = g.displayWidth * 0.75;
          const mx = g.x + Math.cos(g.rotation) * len;
          const my = g.y + Math.sin(g.rotation) * len;
          const flash = this.add.star(mx, my, 6, 3, 9, 0xfff0a0);
          this.art.add(flash);
          this.tweens.add({ targets: flash, scale: 1.8, alpha: 0, duration: 120, onComplete: () => flash.destroy() });
          const white = this.add.rectangle(0, 0, WIDTH, ART_H, 0xffffff, i === 0 ? 0.7 : 0.35).setOrigin(0);
          this.art.add(white);
          this.tweens.add({ targets: white, alpha: 0, duration: 220, onComplete: () => white.destroy() });
          this.tweens.add({ targets: g, rotation: g.rotation - face * 0.22, duration: 60, yoyo: true });
          const puff = this.add.circle(mx, my, 4, 0xd8d0d0, 0.7);
          this.art.add(puff);
          this.tweens.add({ targets: puff, y: my - 20, scale: 3, alpha: 0, duration: 1400, onComplete: () => puff.destroy() });
          this.cameras.main.shake(i === 0 ? 220 : 120, i === 0 ? 0.012 : 0.006);
          audio.shot(o.sound ?? 'pistol');
          o.onShot?.(i);
        });
      }
    });
  }

  /** Someone hit: a jolt, then they crumple to the floor. */
  private fall(p: Phaser.GameObjects.Sprite, dir: number, delay = 0): void {
    this.time.delayedCall(delay, () => {
      if (!p.active) return;
      this.tweens.killTweensOf(p);
      p.setTintFill(0xffffff);
      this.time.delayedCall(70, () => p.active && p.clearTint());
      this.tweens.add({ targets: p, x: p.x + dir * 6, duration: 90 });
      this.tweens.add({ targets: p, rotation: dir * Math.PI / 2, duration: 700, delay: 150, ease: 'Bounce.easeOut' });
    });
  }

  /** A bird (a little 'v') flapping across the sky. */
  private bird(y: number, ms: number, delay: number, color = 0x2a2030): void {
    this.time.delayedCall(delay, () => {
      const g = this.add.graphics();
      this.art.add(g);
      const o = { x: -10, f: 0 };
      this.tweens.add({ targets: o, x: WIDTH + 10, duration: ms, onUpdate: () => {
        o.f++;
        const up = Math.floor(o.f / 8) % 2 ? 2 : -1;
        g.clear().lineStyle(1, color).beginPath().moveTo(o.x - 4, y + up).lineTo(o.x, y).lineTo(o.x + 4, y + up).strokePath();
      }, onComplete: () => g.destroy() });
    });
  }

  private sky(top: number, bottom: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(top), Phaser.Display.Color.ValueToColor(bottom), steps, i);
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).fillRect(0, (ART_H / steps) * i, WIDTH, ART_H / steps + 1);
    }
    this.art.add(g);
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
    const L = this.art;
    const R = (x: number, y: number, w: number, h: number, c: number): Phaser.GameObjects.Rectangle => { const r = this.add.rectangle(x, y, w, h, c).setOrigin(0); L.add(r); return r; };
    switch (key) {
      case 'train': {
        const g = this.sky(0x1a1a3a, 0x5a4a6a);
        this.skyline(g, 120, 0x22203a);
        R(0, 120, WIDTH, 66, 0x5a5650); R(0, 150, WIDTH, 4, 0x3a3a44); R(0, 168, WIDTH, 4, 0x3a3a44);
        // the train: engine and three cars, pulling away to the right
        const train = this.add.container(0, 0);
        L.add(train);
        const TR = (x: number, y: number, w: number, h: number, c: number): void => { train.add(this.add.rectangle(x, y, w, h, c).setOrigin(0)); };
        for (let i = 0; i < 3; i++) { TR(160 - i * 104, 96, 100, 60, i === 0 ? 0x2a2a34 : 0x6a2a30); for (let w = 0; w < 4; w++) TR(170 - i * 104 + w * 22, 104, 14, 12, 0xffd890); }
        TR(264, 110, 60, 46, 0x1c1622); TR(300, 80, 14, 30, 0x1c1622);
        const mo = this.add.sprite(212, 126, charKey('mo'), 4).setScale(1.2).setOrigin(0.5, 1);
        train.add(mo);
        this.tweens.add({ targets: mo, angle: { from: -6, to: 6 }, duration: 260, yoyo: true, repeat: -1 }); // waving out the window
        this.tweens.add({ targets: train, x: 560, duration: 13000, ease: 'Quad.easeIn', delay: 800 });
        this.every(380, () => {
          const c = this.add.circle(train.x + 307, 80, 5, 0xc8c0c8, 0.7);
          L.add(c);
          this.tweens.add({ targets: c, y: 30, x: c.x - 30, scale: 3, alpha: 0, duration: 2400, onComplete: () => c.destroy() });
        });
        L.bringToTop(train);
        const dez = this.person('dez', 60, 176, false);
        const jul = this.person('julian', 110, 176, false);
        this.walkTo(dez, 120, 2600, 3500);
        this.walkTo(jul, 170, 2600, 3800);
        break;
      }
      case 'casino_fbi': {
        this.sky(0x2a1018, 0x6a2030);
        R(0, 40, WIDTH, 146, 0x8a1e2e); R(140, 40, 200, 110, 0x3a1a10); R(150, 50, 180, 100, 0xf0c040); R(160, 60, 160, 90, 0x2a1418);
        L.add(txt(this, 170, 46, 'LAKESHORE CASINO', 0x8a1e2e));
        // marquee bulbs chasing round the door
        const bulbs: Phaser.GameObjects.Arc[] = [];
        for (let x = 150; x <= 330; x += 12) { bulbs.push(this.add.circle(x, 52, 2, 0xfff0a0)); }
        bulbs.forEach((b) => L.add(b));
        let k = 0;
        this.every(120, () => { k++; bulbs.forEach((b, i) => b.setAlpha((i + k) % 3 === 0 ? 1 : 0.25)); });
        const dez = this.person('dez', 120, 176); const jul = this.person('julian', 60, 176);
        this.walkTo(dez, 210, 3000, 200); this.walkTo(jul, 270, 3600, 200);
        ['fbi', 'haines', 'fbi'].forEach((f, i) => {
          const a = this.person(f, -40 - i * 40, 180);
          this.walkTo(a, 60 + i * 44, 3000, 2600 + i * 300);
          if (f === 'fbi') this.gunUp(a, 'thompson', -0.05, { delay: 6000 + i * 200, raise: 2200, shots: 0 });
        });
        break;
      }
      case 'roof': {
        const g = this.sky(0xf0a040, 0xd85a50);
        const sun = this.add.circle(360, 96, 34, 0xffe0a0);
        L.add(sun);
        this.tweens.add({ targets: sun, y: 150, duration: 16000, ease: 'Sine.easeIn' });
        this.bird(60, 7000, 1500); this.bird(74, 8000, 2600); this.bird(48, 9000, 6000);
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
        const glow = this.add.circle(300, 120, 60, 0xffa030, 0.15);
        L.add(glow);
        this.flicker(glow, 0.16, 0.08, 70);
        const mo = this.person('mo', 300, 170, true);
        this.gunUp(mo, 'm1911', 0.45, { delay: 800, raise: 3000, hold: 1200, shots: 5, every: 520 });
        break;
      }
      case 'freighter': {
        this.sky(0x6a7a9a, 0xc8b8a8);
        R(0, 120, WIDTH, 66, 0x2a5a8a);
        const ship = this.add.container(0, 0);
        L.add(ship);
        const SR = (x: number, y: number, w: number, h: number, c: number): void => { ship.add(this.add.rectangle(x, y, w, h, c).setOrigin(0)); };
        SR(120, 90, 240, 40, 0x3a3a44); SR(300, 60, 40, 32, 0xe8e0d0); SR(312, 40, 12, 22, 0x8a2a20);
        const jul = this.add.sprite(200, 92, charKey('julian'), 10).setScale(1).setOrigin(0.5, 1);
        ship.add(jul);
        this.tweens.add({ targets: ship, y: 3, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: ship, x: 220, scale: 0.8, duration: 15000, ease: 'Sine.easeIn' });
        this.every(500, () => {
          const c = this.add.circle(ship.x + 318 * ship.scale, ship.y + 40 * ship.scale, 4, 0x8a8890, 0.6);
          L.add(c);
          this.tweens.add({ targets: c, y: c.y - 40, x: c.x - 30, scale: 3, alpha: 0, duration: 2600, onComplete: () => c.destroy() });
        });
        // waves
        this.every(240, () => {
          const w = this.add.rectangle(WIDTH + 10, 140 + Math.random() * 40, 10, 1, 0xd8e8f8, 0.6);
          L.add(w);
          this.tweens.add({ targets: w, x: -20, duration: 4000, onComplete: () => w.destroy() });
        });
        break;
      }
      case 'letter': {
        R(0, 0, WIDTH, ART_H, 0x5a3a22);
        const lamp = this.add.circle(420, 30, 90, 0xffc070, 0.12);
        L.add(lamp);
        this.flicker(lamp, 0.12, 0.04, 140);
        const paper = this.add.rectangle(240, 92, 260, 150, 0xf4f0e8).setAngle(-3);
        L.add(paper);
        this.tweens.add({ targets: paper, angle: -2, duration: 2400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        L.add(this.add.rectangle(180, 90, 110, 120, 0xd8c8a0).setAngle(4));
        this.person('mo', 180, 140, false, { tint: 0xd8b888, scale: 0.9 });
        L.add(txt(this, 250, 110, "I'm sorry. I am.", 0x3a2a1a));
        break;
      }
      case 'nicky': {
        this.sky(0x2a1018, 0x6a2030);
        R(0, 120, WIDTH, 66, 0x8a1e2e);
        this.rain(1);
        const nicky = this.person('nicky', 110, 172);
        const mo = this.person('mo', 320, 172, false);
        this.walkTo(mo, 340, 1200, 0);
        this.gunUp(nicky, 'revolver', 0.02, { delay: 1200, raise: 3400, hold: 1400, sound: 'pistol', onShot: () => this.fall(mo, 1, 40) });
        break;
      }
      case 'table_full':
      case 'table': {
        R(0, 0, WIDTH, ART_H, 0x2a1418);
        R(40, 110, 400, 40, 0xf0e8d8); R(40, 146, 400, 6, 0x7a4a28);
        if (key === 'table_full') {
          for (let i = 0; i < 5; i++) {
            const g = this.person('patron', 90 + i * 70, 116, i % 2 === 0);
            this.time.delayedCall(5000 + i * 1400, () => { if (g.active) this.tweens.add({ targets: g, alpha: 0, y: g.y - 6, duration: 1200 }); });
          }
        }
        this.person('dez', 440, 130, true);
        for (let i = 0; i < 6; i++) {
          const f = this.add.circle(80 + i * 65, 100, 4, 0xffd070);
          const halo = this.add.circle(80 + i * 65, 100, 14, 0xffb040, 0.15);
          L.add(halo); L.add(f);
          this.flicker(f, 0.9, 0.1, 80 + i * 9);
          this.flicker(halo, 0.15, 0.07, 110 + i * 7);
        }
        break;
      }
      case 'raid': {
        this.sky(0x101018, 0x2a2a3a);
        R(0, 120, WIDTH, 66, 0x3a3a44);
        const fbi = this.person('fbi', 80, 176);
        const ferro = this.person('ferro', 400, 176, true);
        const mo = this.person('mo', 240, 176);
        this.gunUp(fbi, 'thompson', 0, { delay: 600, raise: 3200, hold: 900, shots: 6, every: 110, sound: 'smg' });
        this.gunUp(ferro, 'shotgun', 0, { delay: 900, raise: 3000, hold: 1000, shots: 2, every: 600, sound: 'shotgun', onShot: (i) => { if (i === 0) this.fall(mo, -1, 60); } });
        // then everyone, everywhere: flashes in the dark
        this.time.delayedCall(6500, () => this.every(160, () => {
          const f = this.add.star(60 + Math.random() * 360, 90 + Math.random() * 60, 6, 2, 7, 0xffe080);
          L.add(f);
          this.tweens.add({ targets: f, alpha: 0, scale: 1.6, duration: 120, onComplete: () => f.destroy() });
        }));
        break;
      }
      case 'courtroom': {
        R(0, 0, WIDTH, ART_H, 0x6a4024); R(0, 120, WIDTH, 66, 0x8a5430); R(180, 40, 120, 80, 0x4a2a18);
        this.person('julian', 240, 120); this.person('dez', 100, 176, false); this.person('brennan', 400, 176, true);
        this.every(1700, () => {
          const f = this.add.rectangle(0, 0, WIDTH, ART_H, 0xffffff, 0.45).setOrigin(0);
          L.add(f);
          this.tweens.add({ targets: f, alpha: 0, duration: 260, onComplete: () => f.destroy() });
        });
        break;
      }
      case 'arizona': {
        this.sky(0x6aa8e0, 0xf0c890);
        R(0, 130, WIDTH, 56, 0xd8a060);
        L.add(this.add.circle(400, 50, 22, 0xfff0b0));
        R(80, 90, 10, 50, 0x3a8a4a); R(70, 100, 8, 20, 0x3a8a4a); R(90, 106, 8, 16, 0x3a8a4a);
        const jul = this.person('julian', 240, 176);
        this.walkTo(jul, 380, 9000, 2500, 146, 1.1);
        const weed = this.add.circle(-10, 168, 7, 0x8a6a3a);
        L.add(weed);
        this.tweens.add({ targets: weed, x: WIDTH + 20, angle: 720, duration: 7000, delay: 1000 });
        this.tweens.add({ targets: weed, y: 160, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.easeOut' });
        break;
      }
      case 'shotgun': {
        this.sky(0x2a1018, 0x5a1a24);
        R(0, 120, WIDTH, 66, 0x8a1e2e);
        this.rain(1);
        const dez = this.person('dez', 160, 176, false);
        const mo = this.person('mo', 110, 176, false);
        const thug = this.person('ferro', 420, 176, true);
        this.walkTo(mo, 250, 1400, 3200);
        this.gunUp(thug, 'shotgun', 0.02, { delay: 500, raise: 3800, hold: 400, sound: 'shotgun', onShot: () => this.fall(mo, -1, 40) });
        void dez;
        break;
      }
      case 'beach': {
        this.sky(0x8ac8f0, 0xd8f0ff);
        R(0, 100, WIDTH, 40, 0x3a8ac8); R(0, 140, WIDTH, 46, 0xf0d8a0);
        L.add(this.add.circle(80, 40, 20, 0xfff0b0));
        R(200, 160, 50, 20, 0xe04050);
        this.every(900, () => {
          const w = this.add.rectangle(0, 138, WIDTH, 2, 0xf0f8ff, 0.8).setOrigin(0);
          L.add(w);
          this.tweens.add({ targets: w, y: 146, alpha: 0, duration: 1800, onComplete: () => w.destroy() });
        });
        this.bird(30, 9000, 500, 0x5a5a6a); this.bird(46, 11000, 3000, 0x5a5a6a);
        const dez = this.person('dez', 150, 176); const lucy = this.person('lucy', 300, 176, true, { scale: 0.8 });
        this.walkTo(lucy, 260, 2000, 2000);
        void dez;
        break;
      }
      default:
        this.sky(0x15131a, 0x2a2630);
    }
  }
}
