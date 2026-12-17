import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { audio } from '../systems/audio';
import { txt, type Txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import { castLook, charKey, filmRig, makeCharacter } from '../systems/textures';
import { heldWeaponKey, type FilmRig } from '../systems/sprites';

/** The picture is drawn in a 480x186 space and shown between letterbox bars. */
export const ART_H = 186;
export const TOP = 22;
export const SUB_Y = TOP + ART_H;

/** Someone in a film shot: their body, and (when drawn from the sprite sheets) an arm that turns at the shoulder. */
export interface Cast {
  c: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Sprite;
  key: string;
  rig: FilmRig | null;
  arm?: Phaser.GameObjects.Container;
  gun?: Phaser.GameObjects.Image;
  face: 1 | -1;
  scale: number;
  sitting: boolean;
}

/** Speaker name colors for subtitles. */
export const SPEAKERS: Record<string, number> = {
  DEZ: 0xc8a070, MO: 0x9fc27a, JULIAN: 0x9ab8e0, COP: 0x8aa0d0, HAINES: 0x8aa0d0, MORROW: 0xd8343a, LUCY: 0xe8a0c0,
  LENA: 0xe8c070, ROSA: 0xc8a0e0, ADA: 0xd8b0a0, RADIO: 0xa89c84, NEWSBOY: 0xa89c84, CONDUCTOR: 0xa89c84,
};
const PACKARD = 0x2f6a3a;

export const HANG = 1.42; // the arm hanging at the side (radians, 0 = straight out in front)

/**
 * The film toolkit shared by the opening and the endings: letterboxed frame with grain, a camera that cuts
 * and moves, people who walk, sit, wave, draw and fall, guns with impact frames, rain, skies and skylines.
 */
export class FilmScene extends Phaser.Scene {
  protected layer!: Phaser.GameObjects.Container;
  /** The picture: everything in the shot, moved and scaled by the camera. */
  protected art!: Phaser.GameObjects.Container;
  /** Timers and loops of the current shot; cleared between panels. */
  protected loops: Phaser.Time.TimerEvent[] = [];
  protected grain!: Phaser.GameObjects.Graphics;
  protected flash!: Phaser.GameObjects.Graphics;

  protected wait(ms: number): Promise<void> { return new Promise((r) => this.time.delayedCall(ms, r)); }

  protected click(): Promise<void> {
    return new Promise((r) => {
      this.time.delayedCall(300, () => {
        const go = (): void => { this.input.off('pointerdown', go); this.input.keyboard?.off('keydown', go); r(); };
        this.input.on('pointerdown', go);
        this.input.keyboard?.on('keydown', go);
      });
    });
  }


  /** A last title card on black. */
  protected async card(text: string): Promise<void> {
    this.clearPanel();
    this.cameras.main.fadeIn(1500);
    const t = txt(this, WIDTH / 2, HEIGHT / 2 - 6, '"' + text + '"', 0xe8dcc0, 2).setOrigin(0.5).setAlpha(0);
    this.layer.add(t);
    this.tweens.add({ targets: t, alpha: 1, duration: 2200 });
    await this.wait(2600);
    await this.click();
    this.cameras.main.fadeOut(900);
    await this.wait(950);
  }


  /** The film frame: the picture, grain and a vignette over it, black bars above and below. */
  protected frame(): void {
    this.art = this.add.container(0, TOP);
    this.layer.add(this.art);
    const mask = this.make.graphics({}, false).fillRect(0, TOP, WIDTH, ART_H);
    this.art.setMask(mask.createGeometryMask());
    if (!this.textures.exists('film_vignette')) {
      const c = document.createElement('canvas');
      c.width = WIDTH; c.height = ART_H;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(WIDTH / 2, ART_H / 2, ART_H * 0.45, WIDTH / 2, ART_H / 2, WIDTH * 0.62);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, WIDTH, ART_H);
      this.textures.addCanvas('film_vignette', c);
    }
    this.layer.add(this.add.image(0, TOP, 'film_vignette').setOrigin(0));
    this.grain = this.add.graphics();
    this.flash = this.add.graphics();
    this.layer.add([this.grain, this.flash]);
    this.layer.add(this.add.rectangle(0, 0, WIDTH, TOP, 0x000000).setOrigin(0));
    this.layer.add(this.add.rectangle(0, SUB_Y, WIDTH, HEIGHT - SUB_Y, 0x000000).setOrigin(0));
    // grain: specks, the odd scratch, and the picture breathing a little
    this.every(70, () => {
      const g = this.grain.clear();
      for (let i = 0; i < 26; i++) g.fillStyle(Math.random() < 0.5 ? 0xffffff : 0x000000, 0.18).fillRect(Math.random() * WIDTH, TOP + Math.random() * ART_H, 1, 1);
      if (Math.random() < 0.08) g.fillStyle(0xffffff, 0.12).fillRect(Math.random() * WIDTH, TOP, 1, ART_H);
      g.fillStyle(0x000000, Math.random() * 0.05).fillRect(0, TOP, WIDTH, ART_H);
    });
    this.shot(WIDTH / 2, ART_H / 2, 1);
  }

  protected clearPanel(): void {
    this.tweens.killAll();
    this.loops.forEach((t) => t.remove());
    this.loops = [];
    this.layer.removeAll(true);
  }


  // ================= the camera =================
  /**
   * Frame the shot on (x, y) of the picture at a zoom: a cut when ms is 0, otherwise a move.
   * The frame never shows past the picture's edges.
   */
  protected shot(x: number, y: number, zoom: number, ms = 0, ease = 'Sine.easeInOut'): void {
    const tx = Phaser.Math.Clamp(WIDTH / 2 - x * zoom, WIDTH - WIDTH * zoom, 0);
    const ty = Phaser.Math.Clamp(TOP + ART_H / 2 - y * zoom, TOP + ART_H - ART_H * zoom, TOP);
    this.tweens.killTweensOf(this.art);
    if (!ms) { this.art.setScale(zoom).setPosition(tx, ty); return; }
    this.tweens.add({ targets: this.art, x: tx, y: ty, scale: zoom, duration: ms, ease });
  }

  /** Cut to a close-up of someone's face (zoom 3.4) at ms. */
  protected face(a: Cast, ms: number, zoom = 3.4): void {
    this.at(ms, () => this.shot(a.c.x, a.c.y - Math.abs(a.c.scaleY) * 30, zoom));
  }

  /** Cut to an insert of someone's gun hand at ms. */
  protected hand(a: Cast, ms: number, zoom = 4): void {
    this.at(ms, () => {
      if (a.gun?.active) {
        // between the hand and the muzzle
        const g = a.gun.getWorldTransformMatrix();
        const [hx, hy] = this.toArt(g.tx, g.ty);
        const [mx, my] = this.toArt(...this.muzzle(a));
        this.shot((hx + mx) / 2, (hy + my) / 2, zoom);
      } else this.shot(a.c.x + a.face * Math.abs(a.c.scaleX) * 10, a.c.y - Math.abs(a.c.scaleY) * 18, zoom);
    });
  }

  /** Run fn at ms into the shot (cancelled if the panel ends first). */
  protected at(ms: number, fn: () => void): void {
    this.loops.push(this.time.delayedCall(ms, fn));
  }

  protected every(ms: number, fn: () => void): void {
    this.loops.push(this.time.addEvent({ delay: ms, loop: true, callback: fn }));
  }

  /** The anime hit: a white frame, then black with speed lines rushing at the point, then back. */
  protected impact(sx: number, sy: number, strong = true): void {
    const g = this.flash;
    g.clear().fillStyle(0xffffff, 0.9).fillRect(0, TOP, WIDTH, ART_H);
    this.at(40, () => {
      if (!g.active) return;
      g.clear().fillStyle(0x000000, strong ? 0.82 : 0.5).fillRect(0, TOP, WIDTH, ART_H);
      for (let i = 0; i < (strong ? 46 : 24); i++) {
        const a = Math.random() * Math.PI * 2;
        const r0 = 40 + Math.random() * 40;
        const r1 = 300;
        g.lineStyle(1 + Math.floor(Math.random() * 2), 0xffffff, 0.8)
          .beginPath().moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0).lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1).strokePath();
      }
      g.fillStyle(0xfff0a0).fillCircle(sx, sy, strong ? 7 : 4);
    });
    this.at(strong ? 150 : 90, () => { if (g.active) g.clear(); });
    this.cameras.main.shake(strong ? 260 : 140, strong ? 0.014 : 0.007);
  }

  // ================= the cast =================
  protected actor(id: string, x: number, y: number, o: { face?: 1 | -1; scale?: number; sit?: boolean; back?: boolean; backSit?: boolean } = {}): Cast {
    let key = charKey(id);
    if (!this.textures.exists(key)) {
      const look = castLook(id);
      key = `char_cast_${id}`;
      if (look) makeCharacter(this, key, look);
    }
    const rig = o.back ? null : filmRig(this, key);
    if (o.backSit && rig) {
      // sitting with their back to the camera, looking where we look
      const c = this.add.container(x, y).setScale((o.scale ?? 1) * 2);
      const body = this.add.sprite(0, 0, rig.body, 2).setOrigin(0.5, 1);
      c.add(body);
      this.art.add(c);
      this.tweens.add({ targets: body, scaleY: 1.02, duration: 1100 + ((x * 7) % 500), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      return { c, body, key, rig, face: 1, scale: (o.scale ?? 1) * 2, sitting: true };
    }
    const scale = (o.scale ?? 1) * 2;
    const face = o.face ?? 1;
    const c = this.add.container(x, y).setScale(scale * face, scale);
    const body = this.add.sprite(0, 0, rig ? rig.body : key, o.back ? 10 : rig && o.sit ? 1 : 0).setOrigin(0.5, 1);
    c.add(body);
    const a: Cast = { c, body, key, rig, face, scale, sitting: !!o.sit };
    if (rig) {
      a.arm = this.add.container(rig.shoulder[0] - 24, rig.shoulder[1] - 48 + (o.sit ? 2 : 0));
      const armImg = this.add.image(0, 0, rig.arm);
      a.arm.add(armImg.setOrigin(2 / armImg.width, 0.5));
      a.arm.setRotation(HANG);
      c.add(a.arm);
    }
    this.art.add(c);
    // breathing
    this.tweens.add({ targets: body, scaleY: 1.025, duration: 900 + ((x * 7) % 400), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return a;
  }

  /** Walk to x (and y), in step, then stand; the arm goes back to the body while walking. */
  protected walk(a: Cast, x: number, ms: number, delay = 0, y?: number): void {
    this.at(delay, () => {
      if (!a.c.active) return;
      a.face = x < a.c.x ? -1 : 1;
      a.c.scaleX = Math.abs(a.c.scaleX) * a.face;
      a.arm?.setVisible(false);
      a.body.setTexture(a.key, 0);
      const anim = a.key + '_walk';
      if (this.anims.exists(anim)) a.body.play(anim);
      this.tweens.add({ targets: a.c, x, ...(y !== undefined ? { y } : {}), duration: ms,
        onComplete: () => {
          if (!a.body.active) return;
          a.body.stop();
          if (a.rig) { a.body.setTexture(a.rig.body, a.sitting ? 1 : 0); a.arm?.setVisible(true); } else a.body.setFrame(0);
        } });
    });
  }

  /** Turn to face the other way. */
  protected turn(a: Cast, face: 1 | -1): void {
    a.face = face;
    a.c.scaleX = Math.abs(a.c.scaleX) * face;
  }

  protected sit(a: Cast): void {
    if (!a.rig) return;
    a.sitting = true;
    a.body.setTexture(a.rig.body, 1);
    if (a.arm) a.arm.y = a.rig.shoulder[1] - 48 + 2;
  }

  /** Put a gun in their hand (pointing where the arm points). */
  protected arm(a: Cast, weapon: string): void {
    const key = heldWeaponKey(this, weapon) ?? 'gun';
    if (a.gun) a.gun.destroy();
    if (a.arm && a.rig) {
      a.gun = this.add.image(a.rig.armLen + 1, 0, key).setOrigin(0.25, 0.45);
      a.arm.addAt(a.gun, 0); // under the arm, so the fist closes over the grip
    } else {
      a.gun = this.add.image(6, -26, key).setOrigin(0.25, 0.45).setRotation(HANG);
      a.c.add(a.gun);
    }
  }

  /** Raise (or lower) the arm to an angle (0 straight out in front, negative up), slowly. */
  protected raise(a: Cast, angle: number, ms: number, delay = 0, ease = 'Sine.easeInOut'): void {
    const target = a.arm ?? a.gun;
    if (!target) return;
    this.at(delay, () => this.tweens.add({ targets: target, rotation: angle, duration: ms, ease }));
  }

  /** The gun's muzzle, on screen. */
  protected muzzle(a: Cast): [number, number] {
    const g = a.gun!;
    const m = g.getWorldTransformMatrix();
    const p = m.transformPoint(g.width * (1 - g.originX), 0);
    return [p.x, p.y];
  }

  /** A point on screen, in the picture's own coordinates (for things that stay put in the shot). */
  protected toArt(x: number, y: number): [number, number] {
    return [(x - this.art.x) / this.art.scale, (y - this.art.y) / this.art.scale];
  }

  /** Where a bullet hits someone: the middle of their chest. */
  protected chest(a: Cast): [number, number] {
    return [a.c.x, a.c.y - Math.abs(a.c.scaleY) * 20];
  }

  /**
   * A bullet in flight, from (x0, y0) to (x1, y1) in the picture: a bright streak. On arrival it either
   * hits someone (blood thrown the way the bullet was going) or something behind (sparks and a hole).
   */
  protected bullet(x0: number, y0: number, x1: number, y1: number, hit: Cast | null, then?: () => void): void {
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const streak = this.add.rectangle(x0, y0, 14, 2, 0xfff4c0).setRotation(ang);
    const glow = this.add.rectangle(x0, y0, 22, 4, 0xffc040, 0.35).setRotation(ang);
    this.art.add([glow, streak]);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    this.tweens.add({ targets: [streak, glow], x: x1, y: y1, duration: Math.max(60, dist / 2.2), ease: 'Linear',
      onComplete: () => {
        streak.destroy(); glow.destroy();
        if (hit) this.blood(x1, y1, ang, 16);
        else this.spark(x1, y1);
        then?.();
      } });
  }

  protected blood(x: number, y: number, ang: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const d = this.add.rectangle(x, y, 2, 2, Phaser.Utils.Array.GetRandom([0xa8141c, 0x8a1018, 0xc02028]));
      this.art.add(d);
      const a = ang + Phaser.Math.FloatBetween(-0.6, 0.6);
      const sp = Phaser.Math.Between(20, 60);
      this.tweens.add({ targets: d, x: x + Math.cos(a) * sp, y: y + Math.sin(a) * sp * 0.6 + Phaser.Math.Between(20, 40), duration: 500, ease: 'Quad.easeIn',
        onComplete: () => this.tweens.add({ targets: d, alpha: 0, duration: 3000, onComplete: () => d.destroy() }) });
    }
  }

  protected spark(x: number, y: number): void {
    const hole = this.add.circle(x, y, 1.5, 0x15121a);
    this.art.add(hole);
    for (let i = 0; i < 6; i++) {
      const sp = this.add.rectangle(x, y, 2, 1, 0xffe080);
      this.art.add(sp);
      const a = Math.random() * Math.PI * 2;
      this.tweens.add({ targets: sp, x: x + Math.cos(a) * 14, y: y + Math.sin(a) * 14, alpha: 0, duration: 220, onComplete: () => sp.destroy() });
    }
  }

  /** Blood spreading under someone who went down. */
  protected pool(a: Cast, dir: number): void {
    const p = this.add.ellipse(a.c.x + dir * 50, a.c.y - 2, 10, 4, 0x6a0c10, 0.9).setScale(0.2);
    this.art.addAt(p, this.art.getIndex(a.c));
    this.tweens.add({ targets: p, scaleX: 10, scaleY: 3.5, duration: 6000, ease: 'Quad.easeOut' });
  }

  /**
   * Fire: flash at the muzzle, an impact frame, the kick, a shell, smoke and the sound, and the bullet(s):
   * at `target` (blood, then onHit) or, with no target, at `at` in the picture (sparks and a hole).
   */
  protected fire(a: Cast, delay: number, o: { sound?: 'pistol' | 'smg' | 'shotgun' | 'rifle'; strong?: boolean; target?: Cast; at?: [number, number]; pellets?: number; onHit?: () => void } = {}): void {
    this.at(delay, () => {
      if (!a.gun?.active) return;
      const [mx, my] = this.muzzle(a);
      this.impact(mx, my, o.strong ?? true);
      const star = this.add.star(mx, my, 6, 3, 10, 0xfff0a0);
      this.layer.add(star);
      this.tweens.add({ targets: star, scale: 2, alpha: 0, duration: 140, onComplete: () => star.destroy() });
      const kick = a.arm ?? a.gun;
      this.tweens.add({ targets: kick, rotation: kick.rotation - 0.3, duration: 60, yoyo: true, ease: 'Quad.easeOut' });
      const shell = this.add.rectangle(mx - a.face * 10, my, 3, 2, 0xd8b040);
      this.layer.add(shell);
      this.tweens.add({ targets: shell, x: shell.x - a.face * 20, y: my + 30, angle: 540, duration: 600, ease: 'Quad.easeIn', onComplete: () => shell.destroy() });
      const puff = this.add.circle(mx, my, 3, 0xd8d0d0, 0.6);
      this.layer.add(puff);
      this.tweens.add({ targets: puff, y: my - 16, scale: 3, alpha: 0, duration: 1300, onComplete: () => puff.destroy() });
      audio.shot(o.sound ?? 'pistol');
      const [ax, ay] = this.toArt(mx, my);
      const n = o.pellets ?? (o.sound === 'shotgun' ? 5 : 1);
      for (let i = 0; i < n; i++) {
        const spread = n > 1 ? (i - (n - 1) / 2) * 6 : 0;
        if (o.target) {
          const [tx, ty] = this.chest(o.target);
          this.bullet(ax, ay, tx, ty + spread, o.target, i === 0 ? o.onHit : undefined);
        } else {
          const [tx, ty] = o.at ?? [ax + a.face * 300, ay + Phaser.Math.Between(-20, 20)];
          this.bullet(ax, ay, tx, ty + spread, null);
        }
      }
    });
  }

  /** Hit: a white jolt, the gun drops, and they go down. */
  protected fall(a: Cast, dir: number): void {
    if (!a.c.active) return;
    this.tweens.killTweensOf(a.body);
    this.tweens.killTweensOf(a.c);
    a.body.stop();
    a.body.setTintFill(0xffffff);
    this.at(80, () => { if (a.body.active) a.body.clearTint(); });
    if (a.gun) {
      const [gx, gy] = this.muzzle(a);
      const lx = (gx - this.art.x) / this.art.scale;
      const ly = (gy - this.art.y) / this.art.scale;
      const g = this.add.image(lx, ly, a.gun.texture.key).setScale(a.c.scaleY).setFlipX(a.face < 0);
      a.gun.destroy();
      a.gun = undefined;
      this.art.add(g);
      this.tweens.add({ targets: g, y: a.c.y - 4, angle: 200 * dir, duration: 600, ease: 'Bounce.easeOut' });
    }
    if (a.arm) this.tweens.add({ targets: a.arm, rotation: HANG + 0.6, duration: 300 });
    this.at(1000, () => this.pool(a, dir));
    this.tweens.add({ targets: a.c, x: a.c.x + dir * 8, duration: 120 });
    this.tweens.add({ targets: a.c, rotation: dir * Math.PI / 2, duration: 900, delay: 180, ease: 'Bounce.easeOut' });
  }

  /** Raise a hand and wave. */
  protected wave(a: Cast, delay: number, times = 4): void {
    if (!a.arm) return;
    this.at(delay, () => {
      this.tweens.add({ targets: a.arm, rotation: -0.75, duration: 500, ease: 'Sine.easeOut',
        onComplete: () => this.tweens.add({ targets: a.arm, rotation: -1.05, duration: 260, yoyo: true, repeat: times,
          onComplete: () => this.tweens.add({ targets: a.arm, rotation: HANG, duration: 700 }) }) });
    });
  }

  // ================= scenery =================
  protected sky(top: number, bottom: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(top), Phaser.Display.Color.ValueToColor(bottom), steps, i);
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).fillRect(0, (ART_H / steps) * i, WIDTH, ART_H / steps + 1);
    }
    this.art.add(g);
    return g;
  }

  protected skyline(g: Phaser.GameObjects.Graphics, base: number, color: number, lit = true): void {
    let x = 0;
    while (x < WIDTH) {
      const w = 14 + ((x * 7) % 22);
      const h = 30 + ((x * 13) % 60);
      g.fillStyle(color).fillRect(x, base - h, w, h);
      if (lit) for (let k = 0; k < 4; k++) if ((x + k * 3) % 5 === 0) g.fillStyle(0xffd070).fillRect(x + 3 + k * 3, base - h + 6 + k * 7, 2, 3);
      x += w + 2;
    }
  }

  protected rect(x: number, y: number, w: number, h: number, c: number, alpha = 1): Phaser.GameObjects.Rectangle {
    const r = this.add.rectangle(x, y, w, h, c, alpha).setOrigin(0);
    this.art.add(r);
    return r;
  }

  protected rain(heavy = 1): void {
    this.every(30, () => {
      for (let k = 0; k < heavy * 2; k++) {
        const d = this.add.rectangle(Math.random() * (WIDTH + 60), -8, 1, 7, 0xaabedc, 0.55).setAngle(12);
        this.art.add(d);
        this.tweens.add({ targets: d, y: ART_H, x: d.x - 40, duration: 520, onComplete: () => d.destroy() });
      }
    });
  }

  protected flicker(o: Phaser.GameObjects.Shape, base: number, spread: number, ms = 90): void {
    this.every(ms, () => { if (o.active) o.setAlpha(Math.max(0, base + (Math.random() - 0.5) * 2 * spread)); });
  }

  protected bird(y: number, ms: number, delay: number, color = 0x2a2030): void {
    this.at(delay, () => {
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

  protected smokeFrom(get: () => [number, number], every = 400, color = 0xc8c0c8): void {
    this.every(every, () => {
      const [x, y] = get();
      const c = this.add.circle(x, y, 5, color, 0.7);
      this.art.add(c);
      this.tweens.add({ targets: c, y: y - 50, x: x - 30, scale: 3, alpha: 0, duration: 2400, onComplete: () => c.destroy() });
    });
  }


  // ================= props =================
  /** Typewriter text in the picture, on screen coordinates (x < 0 centres it). */
  protected typed(x: number, y: number, s: string, color = 0xf4ecdc, scale = 1, ms = 45): Txt {
    const full = sanitize(s);
    const t = txt(this, Math.max(0, x), y, '', color, scale);
    this.layer.add(t);
    let i = 0;
    const ev = this.time.addEvent({ delay: ms, repeat: full.length, callback: () => {
      if (!t.active) { ev.remove(); return; }
      i++; t.setText(full.slice(0, i));
      if (x < 0) t.setX(Math.round(WIDTH / 2 - (full.length * 6 * scale) / 2));
      if (full[i - 1] && full[i - 1] !== ' ') audio.click();
    } });
    this.loops.push(ev);
    return t;
  }

  protected paper(headline: string, sub: string, color = false): Phaser.GameObjects.Container {
    const p = this.add.container(240, 93);
    const ink = color ? 0x1a1a22 : 0x2a2018;
    p.add(this.add.rectangle(0, 0, 250, 160, color ? 0xf4f0e4 : 0xe8dcc0));
    p.add(txt(this, 0, -72, 'THE PORT ASHBY HERALD', ink).setOrigin(0.5, 0));
    p.add(this.add.rectangle(0, -60, 230, 1, ink));
    const h = txt(this, 0, -52, headline, color ? 0xb02020 : ink, 2).setOrigin(0.5, 0);
    if (h.width > 236) h.setScale(236 / h.width * 2 / 2);
    p.add(h);
    if (sub) p.add(txt(this, 0, -26, sub, ink).setOrigin(0.5, 0));
    for (let i = 0; i < 6; i++) { p.add(this.add.rectangle(-60, -6 + i * 8, 100, 2, 0x8a7a60)); }
    p.add(this.add.rectangle(56, 14, 96, 52, color ? 0x6a6a70 : 0x8a7a60));
    this.art.add(p);
    return p;
  }

  /** The paper spins in from nowhere and slaps down, the old newsreel way. */
  protected spinIn(p: Phaser.GameObjects.Container): void {
    p.setScale(0.05).setAngle(-720);
    this.tweens.add({ targets: p, scale: 1, angle: -3, duration: 700, ease: 'Cubic.easeOut', onComplete: () => audio.punch() });
    audio.whoosh();
  }

  protected bars(x: number, y: number, w: number, h: number, gap = 8, c = 0x2a2a30): Phaser.GameObjects.Container {
    const g = this.add.container(0, 0);
    for (let bx = x; bx <= x + w; bx += gap) g.add(this.add.rectangle(bx, y, 2, h, c).setOrigin(0));
    g.add(this.add.rectangle(x, y, w + 2, 3, c).setOrigin(0));
    g.add(this.add.rectangle(x, y + h - 3, w + 2, 3, c).setOrigin(0));
    this.art.add(g);
    return g;
  }

  /** A green Packard, side on: body, cab, wheels and a window someone can lean out of. */
  protected packard(x: number, y: number, face: 1 | -1 = 1): Phaser.GameObjects.Container {
    const c = this.add.container(x, y).setScale(face, 1);
    c.add(this.add.rectangle(-46, -22, 92, 16, PACKARD).setOrigin(0));
    c.add(this.add.rectangle(-26, -36, 46, 15, PACKARD).setOrigin(0));
    c.add(this.add.rectangle(-22, -33, 18, 10, 0x9ac0c8).setOrigin(0));
    c.add(this.add.rectangle(0, -33, 16, 10, 0x9ac0c8).setOrigin(0));
    c.add(this.add.rectangle(30, -24, 16, 6, 0x1e4a28).setOrigin(0));
    c.add(this.add.rectangle(44, -20, 3, 5, 0xfff0b0).setOrigin(0));
    c.add(this.add.rectangle(-46, -10, 92, 2, 0xc8c8c0).setOrigin(0));
    for (const wx of [-28, 28]) { c.add(this.add.circle(wx, -6, 8, 0x15151a)); c.add(this.add.circle(wx, -6, 3, 0xb8b8b0)); }
    this.art.add(c);
    return c;
  }

  /** A head and shoulders in a car window (sprite cropped by the door). */
  protected inWindow(car: Phaser.GameObjects.Container, id: string, wx: number): Phaser.GameObjects.Sprite {
    const s = this.add.sprite(wx, -26, 'char_' + id, 0).setOrigin(0.5, 0.5).setScale(0.9);
    s.setCrop(0, 0, 48, 26);
    car.addAt(s, 3);
    return s;
  }

  protected dust(x: number, y: number, n = 14): void {
    for (let i = 0; i < n; i++) {
      const d = this.add.circle(x + Phaser.Math.Between(-20, 20), y, Phaser.Math.Between(3, 7), 0xc8a878, 0.6);
      this.art.add(d);
      this.tweens.add({ targets: d, x: d.x + Phaser.Math.Between(-40, 40), y: y - Phaser.Math.Between(6, 30), scale: 2.5, alpha: 0, duration: 1400 + Math.random() * 800, onComplete: () => d.destroy() });
    }
  }

}
