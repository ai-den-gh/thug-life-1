import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { session } from '../systems/session';
import { cloud } from '../systems/cloud';
import { audio } from '../systems/audio';
import { txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import { castLook, charKey, filmRig, makeCharacter } from '../systems/textures';
import { heldWeaponKey, type FilmRig } from '../systems/sprites';
import { moSurvives, resolveEnding, type EndingId } from '../core/endings';
import endings from '../data/endings.json';
import { unlock } from '../systems/achievements';

interface Panel { art: string; lines: string[]; year?: string }
interface Ending { title: string; theme: string; card?: string; panels: Panel[] }

/** The picture is drawn in a 480x186 space and shown between letterbox bars. */
const ART_H = 186;
const TOP = 22;
const SUB_Y = TOP + ART_H;

/** Someone in a film shot: their body, and (when drawn from the sprite sheets) an arm that turns at the shoulder. */
interface Cast {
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

const HANG = 1.42; // the arm hanging at the side (radians, 0 = straight out in front)

/**
 * The endings as short films: letterboxed, with film grain, cuts and camera moves between close-ups and
 * wide shots, people who walk, sit, wave, draw and fall, guns that come up in their hands, and impact
 * frames when they go off. Then the credits.
 */
export class EndingScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  /** The picture: everything in the shot, moved and scaled by the camera. */
  private art!: Phaser.GameObjects.Container;
  /** Timers and loops of the current shot; cleared between panels. */
  private loops: Phaser.Time.TimerEvent[] = [];
  private grain!: Phaser.GameObjects.Graphics;
  private flash!: Phaser.GameObjects.Graphics;

  constructor() { super('Ending'); }

  create(): void {
    const id: EndingId = resolveEnding(session.state);
    session.setFlag(`ENDING_${id}`);
    void cloud.recordEnding(id);
    const e = (endings as Record<string, Ending>)[id];
    // Nobody Walks Away has no score: just the rain, Rosa's bells and the radio, low
    audio.rain(id === 'NOBODY');
    audio.playTheme(e.theme || null);
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x050405).setOrigin(0);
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
    const t3 = txt(this, WIDTH / 2, 168, id === 'NOBODY' ? 'Desmond Carter - Marco Rossi - Julian Price  1941' : moSurvives(id) ? 'All three of them made it.' : 'Marco "Mo" Rossi  1919 - 1941', 0xd8343a).setOrigin(0.5);
    cam.fadeIn(1200);
    await this.click();
    [t1, t2, t3].forEach((t) => t.destroy());
    for (const p of e.panels) {
      this.clearPanel();
      cam.fadeIn(500);
      this.frame();
      this.drawArt(p.art);
      if (p.year) this.layer.add(txt(this, 12, TOP + 8, p.year, 0xffb347, 3));
      for (const l of p.lines) {
        const full = sanitize(l);
        const t = txt(this, WIDTH / 2, SUB_Y + 12, '', 0xf4ecdc).setMaxWidth(WIDTH - 40).setOrigin(0.5, 0);
        this.layer.add(t);
        for (let i = 0; i <= full.length; i += 2) { t.setText(full.slice(0, i)); if (full[i] && full[i] !== ' ' && i % 4 === 0) audio.voice('NARRATOR'); await this.wait(16); }
        t.setText(full);
        await this.click();
        t.destroy();
      }
      cam.fadeOut(500);
      await this.wait(550);
    }
    if (e.card) await this.card(e.card);
    await this.credits(id);
  }

  /** A last title card on black. */
  private async card(text: string): Promise<void> {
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

  /** After the credits of Nobody Walks Away: what led here, so the player knows what they did. */
  private async ledger(): Promise<void> {
    this.clearPanel();
    this.cameras.main.fadeIn(800);
    const s = session.state;
    const rows: [string, string, number][] = [
      ['Crew trust', `${Math.round(s.meters.CREW_TRUST)} / 100`, 0xd8343a],
      ["Mo's hope", `${Math.round(s.meters.MO_HOPE)} / 100`, 0xd8343a],
      ['The ledger', s.choices.C1 === 'REAL' ? 'Julian gave Haines the real one' : 'Julian forged it', 0xa89c84],
      ['Chapter 10', s.choices.C3 === 'ACCUSE' ? 'Dez accused Julian in front of Morrow' : String(s.choices.C3 ?? '-'), 0xa89c84],
    ];
    this.layer.add(txt(this, WIDTH / 2, 40, 'WHAT LED HERE', 0xe8dcc0, 2).setOrigin(0.5));
    rows.forEach(([k, v, c], i) => {
      const y = 82 + i * 26;
      this.layer.add(txt(this, 70, y, k, 0x8a8070));
      this.layer.add(txt(this, 190, y, v, c));
      if (i < 2) {
        const n = i === 0 ? s.meters.CREW_TRUST : s.meters.MO_HOPE;
        this.layer.add(this.add.rectangle(190, y + 12, 200, 4, 0x2a2420).setOrigin(0));
        const bar = this.add.rectangle(190, y + 12, 0, 4, 0xd8343a).setOrigin(0);
        this.layer.add(bar);
        this.tweens.add({ targets: bar, width: 2 * Math.max(0, Math.min(100, n)), duration: 1200, delay: 300 + i * 300 });
      }
    });
    this.layer.add(txt(this, WIDTH / 2, 200, 'Keep the crew together. Give Mo something to hope for.', 0x9fc27a).setOrigin(0.5));
    this.layer.add(txt(this, WIDTH / 2, 214, 'There is a way where all three of them make it.', 0x9fc27a).setOrigin(0.5));
    await this.wait(1600);
    await this.click();
  }

  /** The achievement for this ending, as a banner, when it's new. */
  private async achievement(id: EndingId): Promise<void> {
    if (!unlock(id)) return;
    const name = (endings as Record<string, Ending>)[id].title;
    this.clearPanel();
    this.cameras.main.fadeIn(500);
    const box = this.add.rectangle(WIDTH / 2, HEIGHT / 2, 300, 54, 0x14100c).setStrokeStyle(2, 0xffb347);
    this.layer.add(box);
    this.layer.add(txt(this, WIDTH / 2, HEIGHT / 2 - 14, 'ACHIEVEMENT UNLOCKED', 0xffb347).setOrigin(0.5));
    this.layer.add(txt(this, WIDTH / 2, HEIGHT / 2 + 6, name, 0xe8dcc0, 2).setOrigin(0.5));
    audio.pickup();
    await this.wait(1200);
    await this.click();
  }

  /** The film frame: the picture, grain and a vignette over it, black bars above and below. */
  private frame(): void {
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

  private clearPanel(): void {
    this.tweens.killAll();
    this.loops.forEach((t) => t.remove());
    this.loops = [];
    this.layer.removeAll(true);
  }

  private async credits(id: EndingId): Promise<void> {
    this.clearPanel();
    this.cameras.main.fadeIn(800);
    const lines = ['BRICK ROW', '', 'Port Ashby, 1939 - 1946', '', 'Desmond "Dez" Carter', 'Marco "Mo" Rossi', 'Julian Price', '', 'Deaths are permanent.', 'There are five other endings.', '', 'Thanks for playing.'];
    const c = this.add.container(0, HEIGHT);
    this.layer.add(c);
    lines.forEach((l, i) => c.add(txt(this, WIDTH / 2, i * 18, l, i === 0 ? 0xe8dcc0 : 0xa89c84, i === 0 ? 3 : 1).setOrigin(0.5, 0)));
    this.tweens.add({ targets: c, y: 40, duration: 9000 });
    await this.wait(9500);
    await this.click();
    if (id === 'NOBODY') await this.ledger();
    await this.achievement(id);
    session.markGameComplete();
    session.goto(this, 'Title', {});
  }

  // ================= the camera =================
  /**
   * Frame the shot on (x, y) of the picture at a zoom: a cut when ms is 0, otherwise a move.
   * The frame never shows past the picture's edges.
   */
  private shot(x: number, y: number, zoom: number, ms = 0, ease = 'Sine.easeInOut'): void {
    const tx = Phaser.Math.Clamp(WIDTH / 2 - x * zoom, WIDTH - WIDTH * zoom, 0);
    const ty = Phaser.Math.Clamp(TOP + ART_H / 2 - y * zoom, TOP + ART_H - ART_H * zoom, TOP);
    this.tweens.killTweensOf(this.art);
    if (!ms) { this.art.setScale(zoom).setPosition(tx, ty); return; }
    this.tweens.add({ targets: this.art, x: tx, y: ty, scale: zoom, duration: ms, ease });
  }

  /** Cut to a close-up of someone's face (zoom 3.4) at ms. */
  private face(a: Cast, ms: number, zoom = 3.4): void {
    this.at(ms, () => this.shot(a.c.x, a.c.y - Math.abs(a.c.scaleY) * 30, zoom));
  }

  /** Cut to an insert of someone's gun hand at ms. */
  private hand(a: Cast, ms: number, zoom = 4): void {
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
  private at(ms: number, fn: () => void): void {
    this.loops.push(this.time.delayedCall(ms, fn));
  }

  private every(ms: number, fn: () => void): void {
    this.loops.push(this.time.addEvent({ delay: ms, loop: true, callback: fn }));
  }

  /** The anime hit: a white frame, then black with speed lines rushing at the point, then back. */
  private impact(sx: number, sy: number, strong = true): void {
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
  private actor(id: string, x: number, y: number, o: { face?: 1 | -1; scale?: number; sit?: boolean; back?: boolean; backSit?: boolean } = {}): Cast {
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
  private walk(a: Cast, x: number, ms: number, delay = 0, y?: number): void {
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
  private turn(a: Cast, face: 1 | -1): void {
    a.face = face;
    a.c.scaleX = Math.abs(a.c.scaleX) * face;
  }

  private sit(a: Cast): void {
    if (!a.rig) return;
    a.sitting = true;
    a.body.setTexture(a.rig.body, 1);
    if (a.arm) a.arm.y = a.rig.shoulder[1] - 48 + 2;
  }

  /** Put a gun in their hand (pointing where the arm points). */
  private arm(a: Cast, weapon: string): void {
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
  private raise(a: Cast, angle: number, ms: number, delay = 0, ease = 'Sine.easeInOut'): void {
    const target = a.arm ?? a.gun;
    if (!target) return;
    this.at(delay, () => this.tweens.add({ targets: target, rotation: angle, duration: ms, ease }));
  }

  /** The gun's muzzle, on screen. */
  private muzzle(a: Cast): [number, number] {
    const g = a.gun!;
    const m = g.getWorldTransformMatrix();
    const p = m.transformPoint(g.width * (1 - g.originX), 0);
    return [p.x, p.y];
  }

  /** A point on screen, in the picture's own coordinates (for things that stay put in the shot). */
  private toArt(x: number, y: number): [number, number] {
    return [(x - this.art.x) / this.art.scale, (y - this.art.y) / this.art.scale];
  }

  /** Where a bullet hits someone: the middle of their chest. */
  private chest(a: Cast): [number, number] {
    return [a.c.x, a.c.y - Math.abs(a.c.scaleY) * 20];
  }

  /**
   * A bullet in flight, from (x0, y0) to (x1, y1) in the picture: a bright streak. On arrival it either
   * hits someone (blood thrown the way the bullet was going) or something behind (sparks and a hole).
   */
  private bullet(x0: number, y0: number, x1: number, y1: number, hit: Cast | null, then?: () => void): void {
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

  private blood(x: number, y: number, ang: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const d = this.add.rectangle(x, y, 2, 2, Phaser.Utils.Array.GetRandom([0xa8141c, 0x8a1018, 0xc02028]));
      this.art.add(d);
      const a = ang + Phaser.Math.FloatBetween(-0.6, 0.6);
      const sp = Phaser.Math.Between(20, 60);
      this.tweens.add({ targets: d, x: x + Math.cos(a) * sp, y: y + Math.sin(a) * sp * 0.6 + Phaser.Math.Between(20, 40), duration: 500, ease: 'Quad.easeIn',
        onComplete: () => this.tweens.add({ targets: d, alpha: 0, duration: 3000, onComplete: () => d.destroy() }) });
    }
  }

  private spark(x: number, y: number): void {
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
  private pool(a: Cast, dir: number): void {
    const p = this.add.ellipse(a.c.x + dir * 50, a.c.y - 2, 10, 4, 0x6a0c10, 0.9).setScale(0.2);
    this.art.addAt(p, this.art.getIndex(a.c));
    this.tweens.add({ targets: p, scaleX: 10, scaleY: 3.5, duration: 6000, ease: 'Quad.easeOut' });
  }

  /**
   * Fire: flash at the muzzle, an impact frame, the kick, a shell, smoke and the sound, and the bullet(s):
   * at `target` (blood, then onHit) or, with no target, at `at` in the picture (sparks and a hole).
   */
  private fire(a: Cast, delay: number, o: { sound?: 'pistol' | 'smg' | 'shotgun' | 'rifle'; strong?: boolean; target?: Cast; at?: [number, number]; pellets?: number; onHit?: () => void } = {}): void {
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
  private fall(a: Cast, dir: number): void {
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
  private wave(a: Cast, delay: number, times = 4): void {
    if (!a.arm) return;
    this.at(delay, () => {
      this.tweens.add({ targets: a.arm, rotation: -0.75, duration: 500, ease: 'Sine.easeOut',
        onComplete: () => this.tweens.add({ targets: a.arm, rotation: -1.05, duration: 260, yoyo: true, repeat: times,
          onComplete: () => this.tweens.add({ targets: a.arm, rotation: HANG, duration: 700 }) }) });
    });
  }

  // ================= scenery =================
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

  private rect(x: number, y: number, w: number, h: number, c: number, alpha = 1): Phaser.GameObjects.Rectangle {
    const r = this.add.rectangle(x, y, w, h, c, alpha).setOrigin(0);
    this.art.add(r);
    return r;
  }

  private rain(heavy = 1): void {
    this.every(30, () => {
      for (let k = 0; k < heavy * 2; k++) {
        const d = this.add.rectangle(Math.random() * (WIDTH + 60), -8, 1, 7, 0xaabedc, 0.55).setAngle(12);
        this.art.add(d);
        this.tweens.add({ targets: d, y: ART_H, x: d.x - 40, duration: 520, onComplete: () => d.destroy() });
      }
    });
  }

  private flicker(o: Phaser.GameObjects.Shape, base: number, spread: number, ms = 90): void {
    this.every(ms, () => { if (o.active) o.setAlpha(Math.max(0, base + (Math.random() - 0.5) * 2 * spread)); });
  }

  private bird(y: number, ms: number, delay: number, color = 0x2a2030): void {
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

  private smokeFrom(get: () => [number, number], every = 400, color = 0xc8c0c8): void {
    this.every(every, () => {
      const [x, y] = get();
      const c = this.add.circle(x, y, 5, color, 0.7);
      this.art.add(c);
      this.tweens.add({ targets: c, y: y - 50, x: x - 30, scale: 3, alpha: 0, duration: 2400, onComplete: () => c.destroy() });
    });
  }

  // ================= the shots =================
  private drawArt(key: string): void {
    const R = this.rect.bind(this);
    switch (key) {
      case 'chair': {
        // from the street in the rain: Dez in Morrow's chair behind the lit window; pull back; the neon goes out
        R(0, 0, WIDTH, ART_H, 0x3a2220);
        for (let y = 3; y < ART_H; y += 7) R(0, y, WIDTH, 1, 0x2a1616);
        for (let y = 0; y < ART_H; y += 14) for (let x = (y / 14) % 2 ? 0 : 12; x < WIDTH; x += 24) R(x, y, 1, 7, 0x2a1616);
        R(146, 66, 188, 104, 0x1a1210);
        R(152, 72, 176, 92, 0x6a4a2a);
        const lamp = this.add.circle(250, 92, 56, 0xffc070, 0.2);
        this.art.add(lamp);
        this.flicker(lamp, 0.2, 0.03, 160);
        R(204, 134, 96, 10, 0x4a2a18); R(212, 144, 8, 20, 0x3a2010); R(284, 144, 8, 20, 0x3a2010);
        R(236, 96, 32, 40, 0x5a1a1a);                      // the chair's high back
        const dez = this.actor('dez', 252, 138, { sit: true, face: -1 });
        this.tweens.add({ targets: dez.c, angle: -10, y: 141, duration: 3000, delay: 2200, ease: 'Sine.easeIn' });
        R(238, 72, 4, 92, 0x1a1210); R(152, 114, 176, 4, 0x1a1210);
        const glow = this.add.rectangle(240, 40, 232, 26, 0x40ff80, 0.16);
        const neon = txt(this, 240, 40, 'THE OLIVE BRANCH', 0x70ffa0, 2).setOrigin(0.5);
        this.art.add([glow, neon]);
        // the sign stutters, then dies
        [6400, 6700, 6800, 7300, 7500].forEach((t, i) => this.at(t, () => { const on = i % 2 === 1; neon.setAlpha(on ? 1 : 0.15); glow.setAlpha(on ? 0.16 : 0); audio.click(); }));
        this.at(8200, () => { neon.setAlpha(0.08); glow.setAlpha(0); });
        this.rain(1);
        this.shot(250, 116, 3.2);
        this.at(700, () => this.shot(240, 92, 1, 7000));
        break;
      }
      case 'haines_box': {
        // the Bureau office: the ledger goes in a box, the lamp goes off
        R(0, 0, WIDTH, ART_H, 0x2a2a30); R(0, 130, WIDTH, 56, 0x3a2e26);
        R(330, 26, 96, 70, 0x6a7088);
        for (let i = 0; i < 11; i++) R(330, 28 + i * 6, 96, 3, 0x9a9ab0);
        R(110, 120, 240, 12, 0x5a3a22); R(120, 132, 10, 40, 0x4a2a18); R(330, 132, 10, 40, 0x4a2a18);
        const haines = this.actor('haines', 250, 122, { sit: true, face: -1 });
        void haines;
        R(140, 96, 70, 24, 0xb08a5a); R(140, 96, 70, 4, 0x8a6a40);
        this.art.add(txt(this, 146, 106, 'CLOSED - 1946', 0x3a2a1a));
        R(158, 86, 30, 10, 0x2a1a10);                     // the ledger, going in
        const glow = this.add.circle(312, 104, 70, 0xffd890, 0.22);
        this.art.add(glow);
        R(304, 96, 16, 8, 0x2a5a3a); R(311, 104, 2, 16, 0x8a8a70);
        const dark = this.add.rectangle(0, 0, WIDTH, ART_H, 0x000000, 0).setOrigin(0);
        this.art.add(dark);
        this.at(5600, () => { glow.setAlpha(0); dark.setFillStyle(0x000000, 0.82); audio.click(); });
        this.shot(240, 110, 1.2);
        this.at(1200, () => this.shot(175, 104, 3, 1400));
        this.at(3600, () => this.shot(240, 110, 1.3, 1600));
        break;
      }
      case 'candle': {
        // St. Anthony's: Rosa lights the same candle; the bells
        R(0, 0, WIDTH, ART_H, 0x12101c);
        R(206, 10, 68, 96, 0x2a3a6a); R(238, 10, 4, 96, 0x12101c); R(206, 56, 68, 3, 0x12101c);
        R(140, 132, 200, 8, 0x5a4a3a); R(150, 140, 6, 40, 0x3a2a20); R(324, 140, 6, 40, 0x3a2a20);
        for (let i = 0; i < 9; i++) {
          const x = 152 + i * 21;
          R(x, 118, 5, 14, 0xf0e8d0);
          const f = this.add.circle(x + 2.5, 114, 2.5, 0xffc060).setAlpha(i === 4 ? 0 : 1);
          const h = this.add.circle(x + 2.5, 114, 10, 0xffa030, i === 4 ? 0 : 0.18);
          this.art.add([h, f]);
          if (i === 4) this.at(2600, () => { f.setAlpha(1); h.setAlpha(0.2); this.flicker(f, 0.95, 0.05, 90); this.flicker(h, 0.2, 0.06, 120); });
          else { this.flicker(f, 0.9, 0.1, 80 + i * 11); this.flicker(h, 0.17, 0.05, 120 + i * 9); }
        }
        this.actor('rosa', 340, 182, { back: true, scale: 0.8 });
        [0, 2600, 5200, 7800].forEach((t) => this.at(t, () => audio.bell()));
        this.shot(240, 100, 1);
        this.at(1600, () => this.shot(240, 116, 3.4, 900));
        this.at(4400, () => this.shot(240, 100, 1.1, 3000));
        break;
      }
      case 'letter_ca': {
        // a letter from California, on Rosa's kitchen table
        R(0, 0, WIDTH, ART_H, 0x5a3a22);
        for (let y = 0; y < ART_H; y += 18) R(0, y, WIDTH, 1, 0x4a2e1a);
        const env = this.add.rectangle(240, 96, 220, 120, 0xf0e6d0).setAngle(-4);
        this.art.add(env);
        this.art.add(txt(this, 176, 70, 'Mrs. R. Rossi', 0x3a2a1a).setAngle(-4));
        this.art.add(txt(this, 176, 84, 'Mulberry St., Port Ashby', 0x3a2a1a).setAngle(-4));
        this.art.add(this.add.circle(318, 64, 16, 0x000000, 0).setStrokeStyle(1, 0x6a3a6a));
        this.art.add(txt(this, 304, 60, 'LOS ANGELES', 0x6a3a6a).setAngle(-12));
        R(300, 42, 22, 26, 0x2a6a9a);
        this.art.add(txt(this, 150, 128, 'from L. Kowalski', 0x5a4a3a).setAngle(-4));
        this.shot(240, 96, 1.2);
        this.at(500, () => this.shot(300, 64, 2.6, 6000));
        break;
      }
      case 'graves': {
        // snow; three headstones side by side; Lucy leaves the king on her father's
        this.sky(0x6a6a7a, 0xb8b8c8);
        R(0, 128, WIDTH, 58, 0xe8e8f0);
        const names = ['CARTER', 'ROSSI', 'PRICE'];
        names.forEach((n, i) => {
          const x = 180 + i * 64;
          R(x, 92, 40, 42, 0x6a6a74); R(x, 92, 40, 4, 0x8a8a94);
          this.art.add(txt(this, x + 20, 104, n, 0x2a2a30).setOrigin(0.5, 0));
          R(x - 2, 132, 44, 4, 0xd0d0dc);
        });
        const lucy = this.actor('lucy', 60, 178);
        this.walk(lucy, 196, 3600, 400);
        const king = this.add.container(196, 92).setAlpha(0);
        king.add([this.add.rectangle(-3, -2, 6, 2, 0x1a1a1a).setOrigin(0), this.add.rectangle(-2, -8, 4, 6, 0x1a1a1a).setOrigin(0),
          this.add.rectangle(-3, -10, 6, 2, 0x1a1a1a).setOrigin(0), this.add.rectangle(-1, -14, 2, 4, 0x1a1a1a).setOrigin(0)]);
        this.art.add(king);
        this.at(4600, () => this.tweens.add({ targets: king, alpha: 1, duration: 400 }));
        this.every(60, () => {
          const f = this.add.circle(Math.random() * WIDTH, -4, 1, 0xffffff, 0.9);
          this.art.add(f);
          this.tweens.add({ targets: f, y: ART_H, x: f.x - 20 + Math.random() * 40, duration: 4000 + Math.random() * 2000, onComplete: () => f.destroy() });
        });
        this.shot(240, 120, 1);
        this.at(5200, () => this.shot(200, 92, 3.6, 900));
        this.at(7600, () => this.shot(240, 120, 1, 3000));
        break;
      }
      case 'for_rent': {
        // the empty garage on Brick Row; a FOR RENT sign; the rain starts again
        this.sky(0x3a3a48, 0x5a5a68);
        R(60, 40, 360, 146, 0x6a3a2c);
        for (let y = 44; y < 186; y += 7) R(60, y, 360, 1, 0x4a2a1e);
        R(100, 90, 160, 96, 0x5a5a60);
        for (let y = 94; y < 186; y += 10) R(100, y, 160, 2, 0x4a4a50);
        R(290, 96, 90, 56, 0x1a1a22); R(334, 96, 3, 56, 0x3a2a20); R(290, 122, 90, 3, 0x3a2a20);
        R(300, 104, 30, 16, 0xf0ece0);
        this.art.add(txt(this, 315, 108, 'FOR RENT', 0xb02020).setOrigin(0.5, 0).setScale(0.5));
        this.art.add(txt(this, 240, 54, 'BRICK ROW GARAGE', 0xc8b89a).setOrigin(0.5, 0));
        R(0, 176, WIDTH, 10, 0x2a2a30);
        this.at(3200, () => this.rain(1));
        this.shot(240, 110, 1);
        this.at(600, () => this.shot(315, 112, 3.4, 5000));
        this.at(6400, () => this.shot(240, 110, 1, 3500));
        break;
      }
      case 'train': {
        // 7:00 PM, Union Station: the train pulls out with Mo hanging out of the window
        const g = this.sky(0x1a1a3a, 0x5a4a6a);
        this.skyline(g, 120, 0x22203a);
        R(0, 120, WIDTH, 66, 0x5a5650); R(0, 150, WIDTH, 4, 0x3a3a44); R(0, 168, WIDTH, 4, 0x3a3a44);
        const train = this.add.container(0, 0);
        this.art.add(train);
        const TR = (x: number, y: number, w: number, h: number, c: number): void => { train.add(this.add.rectangle(x, y, w, h, c).setOrigin(0)); };
        for (let i = 0; i < 3; i++) { TR(160 - i * 104, 96, 100, 60, i === 0 ? 0x2a2a34 : 0x6a2a30); for (let w = 0; w < 4; w++) TR(170 - i * 104 + w * 22, 104, 14, 12, 0xffd890); }
        TR(264, 110, 60, 46, 0x1c1622); TR(300, 80, 14, 30, 0x1c1622);
        const mo = this.add.sprite(212, 126, charKey('mo'), 4).setScale(1.2).setOrigin(0.5, 1);
        train.add(mo);
        this.tweens.add({ targets: mo, angle: { from: -8, to: 8 }, duration: 240, yoyo: true, repeat: -1 });
        this.smokeFrom(() => [train.x + 307, 80], 380);
        const dez = this.actor('dez', 40, 176);
        const jul = this.actor('julian', 120, 176);
        // wide; close on Mo at the window; the train starts to move; back wide as it goes
        this.shot(240, 110, 1);
        this.at(1200, () => this.shot(212, 110, 2.6));
        this.at(1400, () => this.tweens.add({ targets: train, x: 600, duration: 12000, ease: 'Quad.easeIn' }));
        this.at(3600, () => this.shot(240, 110, 1.15, 0));
        this.walk(dez, 160, 2600, 3800);
        this.walk(jul, 270, 2600, 4000);
        this.wave(jul, 6900, 5);
        this.wave(dez, 7300, 4);
        this.face(jul, 7100, 3.2);
        this.face(dez, 8200, 3.2);
        this.at(9300, () => this.shot(225, 140, 1.4));
        this.at(9400, () => this.shot(300, 110, 1, 3000));
        break;
      }
      case 'casino_fbi': {
        // Dez and Julian walk in the front door, the G-men behind them, guns coming up
        this.sky(0x2a1018, 0x6a2030);
        R(0, 40, WIDTH, 146, 0x8a1e2e); R(140, 40, 200, 110, 0x3a1a10); R(150, 50, 180, 100, 0xf0c040); R(160, 60, 160, 90, 0x2a1418);
        this.art.add(txt(this, 170, 46, 'LAKESHORE CASINO', 0x8a1e2e));
        const bulbs: Phaser.GameObjects.Arc[] = [];
        for (let x = 150; x <= 330; x += 12) bulbs.push(this.add.circle(x, 52, 2, 0xfff0a0));
        bulbs.forEach((b) => this.art.add(b));
        let k = 0;
        this.every(120, () => { k++; bulbs.forEach((b, i) => b.setAlpha((i + k) % 3 === 0 ? 1 : 0.25)); });
        const dez = this.actor('dez', 150, 176); const jul = this.actor('julian', 50, 176);
        this.walk(dez, 270, 3000, 200); this.walk(jul, 370, 3600, 200);
        const agents = ['fbi', 'haines', 'fbi'].map((f, i) => this.actor(f, -40 - i * 40, 180));
        agents.forEach((a, i) => this.walk(a, 40 + i * 56, 3000, 2600 + i * 300));
        this.shot(240, 110, 1);
        this.at(2400, () => this.shot(80, 140, 2.2, 1600));
        agents.forEach((a, i) => { if (i !== 1) { this.at(5800, () => this.arm(a, 'thompson')); this.raise(a, -0.05, 2400, 6000 + i * 250); } });
        this.hand(agents[0], 6600, 3.4);
        this.face(agents[1], 7600, 3.2);
        this.face(dez, 8300, 3.2);
        this.at(9000, () => this.shot(200, 120, 1.25, 1200));
        break;
      }
      case 'roof': {
        // the garage roof at sundown: the four of them sit on the ledge, backs to us, watching the sun go down over the lake
        const g = this.sky(0xf0a040, 0xd85a50);
        const sun = this.add.circle(250, 92, 34, 0xffe0a0);
        const halo = this.add.circle(250, 92, 60, 0xffd080, 0.25);
        this.art.add([halo, sun]);
        this.tweens.add({ targets: [sun, halo], y: 140, duration: 20000, ease: 'Sine.easeIn' });
        R(0, 120, WIDTH, 40, 0x2a5a8a);
        // the sun's path on the water
        const glint = this.add.rectangle(250, 128, 40, 2, 0xffe0a0, 0.6);
        this.art.add(glint);
        this.every(400, () => glint.setSize(30 + Math.random() * 30, 2).setX(250 - glint.width / 2 + 20));
        void g;
        R(0, 118, WIDTH, 3, 0x6a3a40); // the far shore, low on the horizon
        R(30, 150, 420, 36, 0x8a4a2c); R(30, 150, 420, 4, 0xc8783a);
        this.bird(60, 7000, 1500); this.bird(74, 8000, 2600); this.bird(48, 9000, 6000);
        const people = [
          this.actor('julian', 150, 154, { backSit: true }),
          this.actor('lucy', 205, 154, { backSit: true, scale: 0.8 }),
          this.actor('dez', 262, 154, { backSit: true }),
          this.actor('mo', 330, 154, { backSit: true }),
        ];
        // close on the backs of their heads one by one, then out to the four of them and the sun
        people.forEach((p, i) => this.at(i * 1500, () => this.shot(p.c.x, p.c.y - 40, 3)));
        this.at(6000, () => this.shot(250, 110, 2.2));
        this.at(6200, () => this.shot(240, 110, 1, 5000));
        break;
      }
      case 'stairwell': {
        // Mo holds the stairs alone: the gun comes up, he fires down into the dark, and he sits down for good
        this.sky(0x0e0c12, 0x2a1a1a);
        for (let i = 0; i < 8; i++) R(60 + i * 30, 160 - i * 16, 120, 16, 0x5a3a2a);
        const glow = this.add.circle(320, 110, 70, 0xffa030, 0.15);
        this.art.add(glow);
        this.flicker(glow, 0.16, 0.08, 70);
        const mo = this.actor('mo', 330, 176, { face: -1 });
        this.arm(mo, 'm1911');
        this.shot(330, 120, 3);
        this.raise(mo, 0.35, 3200, 600);
        this.at(3000, () => this.shot(280, 130, 1.6, 900));
        this.hand(mo, 2000);
        this.face(mo, 3300, 3.6);
        this.at(4200, () => this.shot(240, 130, 1.2));
        [4400, 5100, 5600, 6400, 7400].forEach((t, i) => this.fire(mo, t, { strong: i === 0, at: [90 + Math.random() * 100, 150 + Math.random() * 20] }));
        // flashes from below, answering, the bullets coming back up into the wall around him
        [4800, 5900, 6900, 7900].forEach((t, i) => this.at(t, () => {
          const fx = 80 + Math.random() * 120;
          const f = this.add.star(fx, 150, 6, 2, 7, 0xffe080);
          this.art.add(f);
          this.tweens.add({ targets: f, alpha: 0, duration: 120, onComplete: () => f.destroy() });
          audio.shot('smg', true);
          if (i < 3) this.bullet(fx, 150, 300 + Math.random() * 60, 90 + Math.random() * 40, null);
          else this.bullet(fx, 150, ...this.chest(mo), mo);
        }));
        this.face(mo, 8300, 3.6);
        this.at(8600, () => { this.raise(mo, HANG, 1400); });
        this.at(9800, () => { this.sit(mo); this.tweens.add({ targets: mo.c, y: 180, duration: 800 }); this.shot(330, 130, 2.6, 2400); });
        break;
      }
      case 'freighter': {
        this.sky(0x6a7a9a, 0xc8b8a8);
        R(0, 120, WIDTH, 66, 0x2a5a8a);
        const ship = this.add.container(0, 0);
        this.art.add(ship);
        const SR = (x: number, y: number, w: number, h: number, c: number): void => { ship.add(this.add.rectangle(x, y, w, h, c).setOrigin(0)); };
        SR(120, 90, 240, 40, 0x3a3a44); SR(300, 60, 40, 32, 0xe8e0d0); SR(312, 40, 12, 22, 0x8a2a20);
        ship.add(this.add.sprite(200, 92, charKey('julian'), 10).setScale(1).setOrigin(0.5, 1));
        this.tweens.add({ targets: ship, y: 3, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: ship, x: 220, scale: 0.8, duration: 15000, ease: 'Sine.easeIn' });
        this.smokeFrom(() => [ship.x + 318 * ship.scale, ship.y + 40 * ship.scale], 500, 0x8a8890);
        this.every(240, () => {
          const w = this.add.rectangle(WIDTH + 10, 140 + Math.random() * 40, 10, 1, 0xd8e8f8, 0.6);
          this.art.add(w);
          this.tweens.add({ targets: w, x: -20, duration: 4000, onComplete: () => w.destroy() });
        });
        this.shot(200, 80, 2.4);
        this.at(800, () => this.shot(260, 100, 1, 6000));
        break;
      }
      case 'letter': {
        R(0, 0, WIDTH, ART_H, 0x5a3a22);
        const lamp = this.add.circle(420, 30, 90, 0xffc070, 0.12);
        this.art.add(lamp);
        this.flicker(lamp, 0.12, 0.04, 140);
        const paper = this.add.rectangle(240, 92, 260, 150, 0xf4f0e8).setAngle(-3);
        this.art.add(paper);
        this.art.add(this.add.rectangle(180, 90, 110, 120, 0xd8c8a0).setAngle(4));
        const mo = this.add.sprite(180, 140, charKey('mo'), 4).setScale(1.8).setOrigin(0.5, 1).setTint(0xd8b888);
        this.art.add(mo);
        this.art.add(txt(this, 250, 110, "I'm sorry. I am.", 0x3a2a1a));
        this.shot(180, 90, 1.8);
        this.at(400, () => this.shot(240, 92, 1.1, 5000));
        this.at(6000, () => this.shot(290, 112, 2.4, 3000));
        break;
      }
      case 'nicky': {
        // in the back: Mo walking away, Nicky's arm coming up behind him
        this.sky(0x2a1018, 0x6a2030);
        R(0, 120, WIDTH, 66, 0x8a1e2e);
        this.rain(1);
        const nicky = this.actor('nicky', 110, 174);
        const mo = this.actor('mo', 300, 174);
        this.walk(mo, 350, 3000, 0);
        this.arm(nicky, 'revolver');
        this.shot(240, 120, 1);
        this.face(nicky, 1000);                   // his eyes
        this.raise(nicky, 0.02, 3400, 1400);
        this.hand(nicky, 2300);                   // the revolver coming up
        this.face(mo, 3200, 2.6);                 // Mo, walking away, not looking back
        this.face(nicky, 4100, 4.2);              // closer
        this.at(4800, () => this.shot(230, 130, 1.2));
        this.fire(nicky, 5300, { target: mo, onHit: () => this.fall(mo, 1) });
        this.at(5700, () => this.shot(340, 150, 2.4));
        this.at(7200, () => this.shot(260, 140, 1.1, 3000));
        break;
      }
      case 'table_full':
      case 'table': {
        // the head of the long table: full, then emptying chair by chair; then only Dez
        R(0, 0, WIDTH, ART_H, 0x2a1418);
        const people: Cast[] = [];
        if (key === 'table_full') for (let i = 0; i < 5; i++) people.push(this.actor('patron', 90 + i * 70, 124, { sit: true, face: i % 2 === 0 ? 1 : -1 }));
        R(40, 110, 400, 40, 0xf0e8d8); R(40, 146, 400, 6, 0x7a4a28);
        const dez = this.actor('dez', 444, 140, { sit: true, face: -1 });
        void dez;
        for (let i = 0; i < 6; i++) {
          const f = this.add.circle(80 + i * 65, 100, 4, 0xffd070);
          const halo = this.add.circle(80 + i * 65, 100, 14, 0xffb040, 0.15);
          this.art.add(halo); this.art.add(f);
          this.flicker(f, 0.9, 0.1, 80 + i * 9);
          this.flicker(halo, 0.15, 0.07, 110 + i * 7);
        }
        people.forEach((p, i) => this.at(4500 + i * 1300, () => this.tweens.add({ targets: p.c, alpha: 0, duration: 1200 })));
        this.shot(240, 110, 1);
        this.at(500, () => this.shot(420, 110, key === 'table' ? 2.6 : 1.4, 9000));
        break;
      }
      case 'raid': {
        // one room, everyone draws: a standoff in close-ups, then the room goes up and Mo falls first
        this.sky(0x101018, 0x2a2a3a);
        R(0, 120, WIDTH, 66, 0x3a3a44);
        const fbi = this.actor('fbi', 80, 176);
        const ferro = this.actor('ferro', 400, 176, { face: -1 });
        const mo = this.actor('mo', 240, 176);
        this.arm(fbi, 'thompson');
        this.arm(ferro, 'shotgun');
        this.arm(mo, 'm1911');
        this.shot(240, 110, 1);
        this.raise(fbi, 0, 2600, 800);
        this.raise(ferro, 0, 2600, 1000);
        this.raise(mo, -0.05, 2000, 1400);
        // cut, cut, cut: hands, eyes, hands
        this.hand(fbi, 1300); this.face(fbi, 1900);
        this.hand(ferro, 2500); this.face(ferro, 3100);
        this.face(mo, 3700); this.hand(mo, 4200);
        this.at(4700, () => this.shot(240, 120, 1.1));
        this.fire(ferro, 5000, { sound: 'shotgun', target: mo, onHit: () => this.fall(mo, -1) });
        [5300, 5420, 5540, 5660, 5780].forEach((t, i) => this.fire(fbi, t, { sound: 'smg', strong: false, at: [380 + i * 12, 70 + i * 9] }));
        this.fire(ferro, 6000, { sound: 'shotgun', at: [40, 90] });
        this.at(6200, () => this.every(160, () => {
          const f = this.add.star(60 + Math.random() * 360, 90 + Math.random() * 60, 6, 2, 7, 0xffe080);
          this.art.add(f);
          this.tweens.add({ targets: f, alpha: 0, scale: 1.6, duration: 120, onComplete: () => f.destroy() });
        }));
        this.at(6400, () => this.shot(230, 160, 2.2, 3000));
        break;
      }
      case 'courtroom': {
        R(0, 0, WIDTH, ART_H, 0x6a4024); R(0, 120, WIDTH, 66, 0x8a5430); R(180, 40, 120, 80, 0x4a2a18);
        this.actor('julian', 240, 120, { sit: true });
        this.actor('dez', 100, 176);
        this.actor('brennan', 400, 176, { face: -1 });
        this.every(1700, () => {
          const f = this.add.rectangle(0, 0, WIDTH, ART_H, 0xffffff, 0.45).setOrigin(0);
          this.art.add(f);
          this.tweens.add({ targets: f, alpha: 0, duration: 260, onComplete: () => f.destroy() });
        });
        this.shot(240, 90, 3);
        this.at(800, () => this.shot(240, 100, 1.3, 4000));
        this.at(5600, () => this.shot(100, 120, 2.8, 0));
        break;
      }
      case 'arizona': {
        this.sky(0x6aa8e0, 0xf0c890);
        R(0, 130, WIDTH, 56, 0xd8a060);
        this.art.add(this.add.circle(400, 50, 22, 0xfff0b0));
        R(80, 90, 10, 50, 0x3a8a4a); R(70, 100, 8, 20, 0x3a8a4a); R(90, 106, 8, 16, 0x3a8a4a);
        const jul = this.actor('julian', 240, 176);
        this.walk(jul, 400, 9000, 2500, 146);
        this.at(2500, () => this.tweens.add({ targets: jul.c, scaleX: 1.1, scaleY: 1.1, duration: 9000 }));
        const weed = this.add.circle(-10, 168, 7, 0x8a6a3a);
        this.art.add(weed);
        this.tweens.add({ targets: weed, x: WIDTH + 20, angle: 720, duration: 7000, delay: 1000 });
        this.tweens.add({ targets: weed, y: 160, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.easeOut' });
        this.shot(240, 130, 2.6);
        this.at(1800, () => this.shot(240, 110, 1, 5000));
        break;
      }
      case 'shotgun': {
        // the shotgun meant for Dez: it comes up slowly, Mo sees it, runs, steps in front of it
        this.sky(0x2a1018, 0x5a1a24);
        R(0, 120, WIDTH, 66, 0x8a1e2e);
        this.rain(1);
        const dez = this.actor('dez', 170, 176);
        const mo = this.actor('mo', 90, 176);
        const thug = this.actor('ferro', 420, 176, { face: -1 });
        this.arm(thug, 'shotgun');
        this.shot(240, 120, 1);
        this.at(800, () => this.shot(415, 125, 3));
        this.raise(thug, 0.02, 3600, 900);
        this.at(2600, () => this.shot(170, 120, 3));             // Dez hasn't seen it
        this.at(3400, () => this.shot(95, 120, 3));              // Mo has
        this.walk(mo, 250, 900, 3900);
        this.at(4300, () => this.shot(250, 130, 1.4));
        this.hand(thug, 1800);
        this.fire(thug, 4900, { sound: 'shotgun', target: mo, onHit: () => this.fall(mo, -1) });
        this.face(dez, 5600, 3);
        this.at(6400, () => { this.walk(dez, 222, 900, 0); });
        this.at(7400, () => { this.sit(dez); this.shot(235, 160, 2.6, 2500); });
        break;
      }
      case 'beach': {
        this.sky(0x8ac8f0, 0xd8f0ff);
        R(0, 100, WIDTH, 40, 0x3a8ac8); R(0, 140, WIDTH, 46, 0xf0d8a0);
        this.art.add(this.add.circle(80, 40, 20, 0xfff0b0));
        R(196, 164, 64, 16, 0xe04050);
        R(218, 160, 18, 8, 0x6a4024);
        this.every(900, () => {
          const w = this.add.rectangle(0, 138, WIDTH, 2, 0xf0f8ff, 0.8).setOrigin(0);
          this.art.add(w);
          this.tweens.add({ targets: w, y: 146, alpha: 0, duration: 1800, onComplete: () => w.destroy() });
        });
        this.bird(30, 9000, 500, 0x5a5a6a); this.bird(46, 11000, 3000, 0x5a5a6a);
        this.actor('dez', 196, 174, { sit: true });
        this.actor('lucy', 262, 174, { sit: true, face: -1, scale: 0.8 });
        this.shot(230, 150, 2.6);
        this.at(500, () => this.shot(240, 100, 1, 7000));
        break;
      }
      default:
        this.sky(0x15131a, 0x2a2630);
    }
  }
}
