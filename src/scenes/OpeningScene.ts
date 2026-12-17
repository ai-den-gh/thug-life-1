import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { audio } from '../systems/audio';
import { session } from '../systems/session';
import { txt, type Txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import { ART_H, FilmScene, SPEAKERS, SUB_Y, TOP, type Cast } from './FilmScene';

/** One line of dialogue in a shot: who says it, and when (ms into the shot). */
interface Line { at: number; who: string; text: string; hold?: number }
interface Shot {
  draw: () => void;
  ms: number;
  lines?: Line[];
  /** 1 = full sepia (the past), 0 = full color. */
  sepia?: number;
  /** A hard cut in (no fade). */
  cut?: boolean;
  theme?: string | null;
}

const SEEN_KEY = 'brickrow.openingSeen';
const GOLD = 0xffc850;

/** Has the opening been shown on this machine yet? (It plays by itself on the very first launch.) */
export function openingSeen(): boolean {
  try { return !!localStorage.getItem(SEEN_KEY); } catch { return true; }
}

/**
 * The opening animation, from the cinematics script: Dez's last night on Brick Row with the kid, the cell
 * door, eight years in newspapers, the city waking, the three men, the ride from the prison, and the title.
 * No input but Esc, which skips to the menu.
 */
export class OpeningScene extends FilmScene {
  private done = false;
  private tint: Phaser.FX.ColorMatrix | null = null;

  constructor() { super('Opening'); }

  create(): void {
    this.done = false;
    this.tint = null;
    try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode */ }
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x000000).setOrigin(0);
    this.layer = this.add.container(0, 0);
    this.input.keyboard?.on('keydown-ESC', () => this.finish());
    if (audio.ctx) void this.play();
    else {
      // the browser won't play sound before the player touches something
      const t = txt(this, WIDTH / 2, HEIGHT / 2, 'click or press a key', 0x8a8070).setOrigin(0.5);
      const go = (): void => {
        this.input.off('pointerdown', go); this.input.keyboard?.off('keydown', go);
        t.destroy(); audio.unlock(); void this.play();
      };
      this.input.on('pointerdown', go);
      this.input.keyboard?.on('keydown', go);
    }
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    audio.rain(false);
    this.cameras.main.fadeOut(500);
    this.time.delayedCall(520, () => session.goto(this, 'Title', {}));
  }

  private async play(): Promise<void> {
    const hint = txt(this, WIDTH - 8, HEIGHT - 10, 'Esc  skip', 0x5a5448).setOrigin(1, 0);
    this.time.delayedCall(5000, () => hint.destroy());
    audio.playTheme(null);
    for (const s of this.shots()) {
      if (this.done) return;
      this.clearPanel();
      this.frame();
      this.setSepia(s.sepia ?? 0);
      if (s.theme !== undefined) audio.playTheme(s.theme);
      s.draw();
      for (const l of s.lines ?? []) this.at(l.at, () => this.subtitle(l));
      const cam = this.cameras.main;
      cam.resetFX();
      if (!s.cut) cam.fadeIn(400);
      await this.wait(s.ms);
      if (this.done) return;
      if (!s.cut) { cam.fadeOut(350); await this.wait(360); }
    }
    if (!this.done) await this.titleCard();
  }

  // ================= film tools =================
  /** The past in sepia, warming to color. WebGL only; on canvas the picture just stays in color. */
  private setSepia(v: number): void {
    this.tint = null;
    const fx = (this.art as unknown as { postFX?: Phaser.GameObjects.Components.FX }).postFX;
    if (!fx || v <= 0) return;
    const cm = fx.addColorMatrix();
    cm.sepia();
    cm.alpha = v;
    this.tint = cm;
  }

  /** A line of dialogue under the picture: the speaker's name in their color, typed out. */
  private subtitle(l: Line): void {
    const [name, color] = [l.who, SPEAKERS[l.who] ?? 0xa89c84];
    const full = sanitize(l.text);
    const label = txt(this, 0, SUB_Y + 14, name + ':', color);
    const t = txt(this, 0, SUB_Y + 14, '', 0xf4ecdc);
    const w = label.width + 6 + full.length * 6;
    label.setX(Math.round(WIDTH / 2 - w / 2));
    t.setX(label.x + label.width + 6);
    this.layer.add([label, t]);
    let i = 0;
    const ev = this.time.addEvent({ delay: 22, repeat: full.length, callback: () => {
      if (!t.active) { ev.remove(); return; }
      i++; t.setText(full.slice(0, i));
      if (full[i] && full[i] !== ' ' && i % 3 === 0) audio.voice(l.who);
    } });
    this.loops.push(ev);
    this.at(l.hold ?? 2800, () => { label.destroy(); t.destroy(); });
  }


  /**
   * Freeze frame with a name card: everything stops dead, a white pop, the picture drains toward grey,
   * and the name stamps in gold.
   */
  private freeze(at: number, name: string, role: string): void {
    this.at(at, () => {
      this.tweens.getTweens().forEach((tw) => tw.pause());
      const stop = (o: Phaser.GameObjects.GameObject): void => {
        if (o instanceof Phaser.GameObjects.Sprite) o.anims.pause();
        if (o instanceof Phaser.GameObjects.Container) o.list.forEach(stop);
      };
      this.art.list.forEach(stop);
      const pop = this.add.rectangle(0, TOP, WIDTH, ART_H, 0xffffff, 0.8).setOrigin(0);
      this.layer.add(pop);
      this.tweens.add({ targets: pop, alpha: 0, duration: 260 });
      const fx = (this.art as unknown as { postFX?: Phaser.GameObjects.Components.FX }).postFX;
      if (fx) { const cm = fx.addColorMatrix(); cm.grayscale(); cm.alpha = 0.55; }
      const band = this.add.rectangle(-WIDTH, TOP + ART_H - 54, WIDTH, 40, 0x000000, 0.7).setOrigin(0);
      const n = txt(this, -WIDTH, TOP + ART_H - 50, name, GOLD, 2);
      const r = txt(this, -WIDTH, TOP + ART_H - 30, role, 0xd8343a);
      this.layer.add([band, n, r]);
      this.tweens.add({ targets: band, x: 0, duration: 260, ease: 'Quad.easeOut' });
      this.tweens.add({ targets: n, x: 24, duration: 320, ease: 'Back.easeOut', delay: 80 });
      this.tweens.add({ targets: r, x: 26, duration: 320, ease: 'Back.easeOut', delay: 220 });
      audio.stamp();
    });
  }







  // ================= the shots =================
  private shots(): Shot[] {
    const R = (x: number, y: number, w: number, h: number, c: number, a = 1): Phaser.GameObjects.Rectangle => this.rect(x, y, w, h, c, a);
    const T = (x: number, y: number, s: string, c: number, scale = 1): Txt => { const t = txt(this, x, y, s, c, scale); this.art.add(t); return t; };
    let kidMo: Cast | null = null;
    return [
      // ---------- O0: the night before. Dez and the kid on the stoop ----------
      { sepia: 1, ms: 26500, theme: null, draw: () => {
        audio.rain(true);
        R(0, 0, WIDTH, ART_H, 0x4a2c22);
        for (let y = 4; y < ART_H; y += 7) R(0, y, WIDTH, 1, 0x3a2018);
        for (let y = 0; y < ART_H; y += 14) for (let x = (y / 14) % 2 ? 0 : 12; x < WIDTH; x += 24) R(x, y, 1, 7, 0x3a2018);
        R(60, 30, 50, 40, 0xffc070); R(84, 30, 2, 40, 0x3a2018); R(60, 48, 50, 2, 0x3a2018);   // a lit window
        R(130, 60, 70, 110, 0x2a1810); R(136, 66, 58, 104, 0x5a3a26);                         // the door
        R(110, 150, 110, 8, 0x8a8078); R(104, 158, 122, 8, 0x7a7068); R(98, 166, 134, 10, 0x6a6058);  // the stoop
        R(0, 176, WIDTH, 10, 0x2a2a2e);
        R(420, 30, 3, 146, 0x1a1a1a); R(410, 26, 22, 6, 0x1a1a1a);
        const lamp = this.add.circle(421, 34, 30, 0xffd080, 0.18); this.art.add(lamp); this.flicker(lamp, 0.18, 0.04, 140);
        // the police car waiting at the curb, a cop by the door
        const car = this.add.container(370, 184);
        car.add(this.add.rectangle(-50, -24, 100, 18, 0x15151a).setOrigin(0));
        car.add(this.add.rectangle(-28, -38, 48, 15, 0x15151a).setOrigin(0));
        car.add(this.add.rectangle(-24, -35, 18, 10, 0x6a7a88).setOrigin(0));
        car.add(this.add.rectangle(-10, -42, 8, 4, 0xd02020).setOrigin(0));
        car.add(txt(this, -26, -18, 'POLICE', 0xe8e8e8));
        for (const wx of [-30, 30]) car.add(this.add.circle(wx, -6, 8, 0x0a0a0c));
        this.art.add(car);
        const cop = this.actor('cop', 300, 180, { face: -1 });
        kidMo = this.actor('mo', 165, 170, { sit: true, scale: 0.7 });
        const dez = this.actor('dez', 236, 180, { face: -1 });
        this.rain(1);
        this.at(600, () => this.typed(12, TOP + 6, 'Brick Row. 1931.', 0xffb347));
        this.shot(240, 110, 1);
        this.at(2300, () => this.shot(200, 130, 2.2, 1200));
        this.face(kidMo, 2400, 3);
        this.face(dez, 5400, 3);
        this.at(8600, () => this.shot(200, 130, 2.2));
        this.face(dez, 11800, 3);
        // he rests a hand on the kid's cap
        this.at(14600, () => { this.shot(200, 130, 2.4); if (dez.arm) this.tweens.add({ targets: dez.arm, rotation: 0.2, duration: 500, yoyo: true, hold: 1600 }); });
        this.face(kidMo!, 18200, 3.2);
        this.at(20700, () => this.shot(260, 120, 1.6));
        this.walk(dez, 330, 2600, 21800);
        this.at(24300, () => { dez.c.setVisible(false); audio.carHorn(); });
        this.at(22500, () => this.shot(170, 130, 3, 2500));
        void cop;
      }, lines: [
        { at: 2500, who: 'MO', text: "They're saying eight years." },
        { at: 5500, who: 'DEZ', text: 'Could be less. If I keep my head down.' },
        { at: 8800, who: 'MO', text: "Mr. Morrow says you didn't have to take it." },
        { at: 12000, who: 'DEZ', text: 'Mr. Morrow says a lot of things.' },
        { at: 15000, who: 'DEZ', text: 'Look after your mother, Marco. And stay off the docks.', hold: 3200 },
        { at: 18500, who: 'MO', text: "I'll write you." },
        { at: 21000, who: 'COP', text: 'Carter. Time.' },
      ] },

      // ---------- O1: the door closes ----------
      { sepia: 1, ms: 2600, cut: true, draw: () => {
        audio.rain(false);
        R(0, 0, WIDTH, ART_H, 0x000000);
        [1300, 1900].forEach((t) => this.at(t, () => { audio.footstep(); audio.chains(); }));
      } },
      { sepia: 1, ms: 3800, cut: true, draw: () => {
        // close on the floor: shackled ankles walk through a strip of window light
        R(0, 0, WIDTH, ART_H, 0x3a3634);
        for (let x = 0; x < WIDTH; x += 40) R(x, 0, 1, ART_H, 0x2e2a28);
        const strip = this.add.polygon(0, 0, [200, 0, 280, 0, 330, ART_H, 230, ART_H], 0xfff0c8, 0.28).setOrigin(0);
        this.art.add(strip);
        const legs = this.add.container(-80, -110).setScale(1.7);
        const shoe = (x: number): Phaser.GameObjects.Container => {
          const s = this.add.container(x, 150);
          s.add(this.add.rectangle(-6, -70, 16, 70, 0x6a6a6a).setOrigin(0));
          s.add(this.add.rectangle(-8, -6, 26, 10, 0x1a1414).setOrigin(0));
          s.add(this.add.rectangle(-7, -18, 18, 4, 0x8a8a90).setOrigin(0));
          return s;
        };
        const a = shoe(0), b = shoe(40);
        legs.add([a, b, this.add.rectangle(10, 134, 34, 2, 0x8a8a90).setOrigin(0)]);
        this.art.add(legs);
        this.tweens.add({ targets: legs, x: 520, duration: 3800 });
        this.tweens.add({ targets: a, y: 144, duration: 300, yoyo: true, repeat: -1 });
        this.tweens.add({ targets: b, y: 144, duration: 300, yoyo: true, repeat: -1, delay: 300 });
        this.every(600, () => { audio.footstep(); audio.chains(); });
      } },
      { sepia: 1, ms: 7000, cut: true, draw: () => {
        // the corridor: a guard leads Dez past the cells; hands rest on the bars; nobody speaks
        R(0, 0, WIDTH, ART_H, 0x4a4440); R(0, 140, WIDTH, 46, 0x3a3634);
        for (let i = 0; i < 6; i++) {
          const x = 10 + i * 80;
          R(x, 30, 70, 110, 0x1e1a18);
          this.bars(x, 30, 68, 110);
          R(x + 22 + (i % 2) * 18, 80, 4, 6, 0xd0a070); R(x + 32 + (i % 2) * 18, 82, 4, 6, 0xd0a070);
        }
        const guard = this.actor('guard', -40, 182);
        const dez = this.actor('dez', -110, 182);
        this.walk(guard, 380, 6600);
        this.walk(dez, 310, 6600);
        this.every(560, () => { audio.footstep(); audio.chains(); });
        this.shot(200, 110, 1.3);
        this.at(200, () => this.shot(300, 110, 1.3, 6600, 'Linear'));
      } },
      { sepia: 1, ms: 9800, cut: true, draw: () => {
        // the cell: Dez steps in and turns; the door swings shut; close on the lock; CLANG; hold on him through the bars
        R(0, 0, WIDTH, ART_H, 0x3e3a36); R(0, 150, WIDTH, 36, 0x2e2a28);
        R(300, 40, 26, 34, 0x9a9488); this.bars(300, 40, 26, 34, 6);                 // the high window
        const shine = this.add.polygon(0, 0, [300, 74, 326, 74, 300, 186, 230, 186], 0xfff0c8, 0.16).setOrigin(0);
        this.art.add(shine);
        R(110, 116, 70, 12, 0x5a4a3a); R(110, 128, 4, 22, 0x3a2a20); R(176, 128, 4, 22, 0x3a2a20);   // the bunk
        const dez = this.actor('dez', 330, 182, { face: -1 });
        this.walk(dez, 240, 1400, 100);
        this.at(1600, () => this.turn(dez, 1));
        const door = this.bars(0, 20, 150, 166, 12, 0x1a1a20);
        door.x = -170;
        const lock = this.add.rectangle(146, 100, 12, 16, 0x5a5a60);
        door.add(lock);
        this.at(2200, () => this.tweens.add({ targets: door, x: 160, duration: 900, ease: 'Quad.easeIn' }));
        this.shot(240, 110, 1.15);
        this.at(3100, () => { this.shot(306, 100, 4.5); audio.lockTick(); });
        this.at(3700, () => { audio.clang(); this.cameras.main.shake(260, 0.012); });
        // his shadow cut into stripes by the bars
        this.at(4600, () => {
          for (let i = 0; i < 9; i++) { const s = R(170 + i * 14, 182, 6, 4, 0x15120f, 0.5); s.setAngle(-8); }
          this.shot(240, 120, 2.2);
          this.tweens.add({ targets: dez.body, scaleY: 1, duration: 10 }); // he stands perfectly still
        });
        this.at(5200, () => this.typed(12, SUB_Y - 16, 'Ashby State Penitentiary. 1931.', 0xffe8c0));
        this.at(6400, () => audio.playTheme('bass'));
      } },

      // ---------- O2: eight years ----------
      { sepia: 1, ms: 3800, cut: true, draw: () => {
        R(0, 0, WIDTH, ART_H, 0x5a5048);
        for (let y = 0; y < ART_H; y += 12) R(0, y, WIDTH, 1, 0x4a4038);
        R(190, 30, 100, 120, 0xe8dcc0); R(190, 30, 100, 18, 0x8a2a20);
        const yr = T(240, 70, '1932', 0x2a2018, 3).setOrigin(0.5, 0);
        ['1933', '1934'].forEach((y, i) => this.at(1100 + i * 1200, () => {
          const page = this.add.rectangle(240, 100, 100, 100, 0xe8dcc0); this.art.add(page);
          this.tweens.add({ targets: page, x: 330, y: 200, angle: 40, alpha: 0, duration: 700 });
          audio.tear(); yr.setText(y);
        }));
        this.shot(240, 90, 1.2);
      } },
      { sepia: 0.9, ms: 3600, cut: true, draw: () => { R(0, 0, WIDTH, ART_H, 0x2a2420); this.spinIn(this.paper('BANKS CLOSE ACROSS STATE', 'Price Savings & Loan Fails')); } },
      { sepia: 0.85, ms: 3600, cut: true, draw: () => {
        R(0, 0, WIDTH, ART_H, 0x2a2420);
        const p = this.paper('PROHIBITION ENDS', 'Taverns open their doors at midnight');
        for (let i = 0; i < 8; i++) p.add(this.add.circle(18 + i * 11, 24 + (i % 2) * 3, 4, 0x3a3028));
        for (let i = 0; i < 4; i++) p.add(this.add.rectangle(20 + i * 22, 8 + (i % 2) * 4, 2, 10, 0x3a3028));
        this.spinIn(p);
      } },
      { sepia: 0.8, ms: 3800, cut: true, draw: () => {
        // a tenement window: Ada holds a toddler at the glass, looking out at the rain
        R(0, 0, WIDTH, ART_H, 0x4a2c22);
        R(150, 20, 180, 150, 0x2a1a12); R(160, 30, 160, 130, 0x4a5a6a);
        const ada = this.actor('ada', 240, 182);
        const baby = this.add.circle(254, 112, 7, 0xe0b090); this.art.add(baby);
        void ada;
        R(238, 30, 4, 130, 0x2a1a12); R(160, 92, 160, 4, 0x2a1a12);
        this.every(80, () => {
          const d = this.add.rectangle(160 + Math.random() * 160, 30, 1, 5, 0xc8d8e8, 0.6); this.art.add(d);
          this.tweens.add({ targets: d, y: 158, duration: 1600 + Math.random() * 800, onComplete: () => d.destroy() });
        });
        this.shot(240, 100, 1.4);
        this.at(300, () => this.shot(240, 96, 1.8, 3400));
      } },
      { sepia: 0.7, ms: 3800, cut: true, draw: () => {
        // years later: Lucy, eight, writes at the kitchen table
        R(0, 0, WIDTH, ART_H, 0x5a3a26); R(150, 20, 180, 80, 0x2a1a12); R(160, 30, 160, 60, 0x4a5a6a);
        R(80, 130, 320, 10, 0x6a4a30); R(90, 140, 6, 46, 0x4a3020); R(384, 140, 6, 46, 0x4a3020);
        this.actor('lucy', 200, 150, { sit: true, scale: 0.65 });
        const env = this.add.rectangle(306, 122, 104, 28, 0xf0e8d8).setAngle(-3); this.art.add(env);
        T(258, 112, 'Mr. D. Carter', 0x2a2018).setAngle(-3);
        T(258, 122, 'Ashby State Pen.', 0x2a2018).setAngle(-3);
        this.shot(240, 120, 1.2);
        this.at(1400, () => this.shot(300, 120, 2.8, 900));
      } },
      { sepia: 0.6, ms: 3600, cut: true, draw: () => {
        // his bunk: the letters, a stack of them, none of them opened
        R(0, 0, WIDTH, ART_H, 0x3e3a36); R(60, 110, 360, 40, 0x5a4a3a); R(60, 104, 360, 8, 0xd8d0c0);
        for (let i = 0; i < 9; i++) R(210 + (i % 3) - 1, 96 - i * 3, 52, 14, i % 2 ? 0xf0e8d8 : 0xe8dccc);
        const last = this.add.rectangle(236, -20, 52, 14, 0xf4ecdc).setAngle(20); this.art.add(last);
        this.at(1200, () => this.tweens.add({ targets: last, y: 66, angle: 2, duration: 600, ease: 'Bounce.easeOut' }));
        this.shot(236, 96, 1.7);
      } },
      { sepia: 0.5, ms: 3800, cut: true, draw: () => {
        R(0, 0, WIDTH, ART_H, 0x2a2420);
        this.actor('morrow', -100, -100); this.actor('patron', -100, -100); // make sure their sprites exist
        const p = this.paper('MORROW CLEARED AGAIN', 'Grand jury: "No evidence"');
        p.add(this.add.sprite(42, 40, 'char_cast_morrow', 0).setScale(0.8).setOrigin(0.5, 1));
        p.add(this.add.sprite(72, 40, 'char_cast_patron', 0).setScale(0.8).setOrigin(0.5, 1).setFlipX(true));
        this.spinIn(p);
      } },
      { sepia: 0.4, ms: 3000, cut: true, draw: () => {
        // the docks: a crane swings a load; a man below looks up too late. Cut away before.
        this.sky(0x6a6a70, 0x9a9690);
        R(0, 150, WIDTH, 36, 0x4a4038); R(300, 20, 10, 130, 0x3a3030);
        const jib = this.add.container(305, 24); jib.add(this.add.rectangle(0, -3, 200, 6, 0x3a3030).setOrigin(1, 0)); this.art.add(jib);
        const rope = this.add.rectangle(0, 0, 1, 70, 0x1a1a1a).setOrigin(0.5, 0); const load = this.add.rectangle(0, 70, 40, 24, 0x6a4a2a).setOrigin(0.5, 0);
        const hook = this.add.container(-180, 3, [rope, load]); jib.add(hook);
        this.tweens.add({ targets: jib, angle: -25, duration: 3000, ease: 'Sine.easeInOut' });
        const man = this.actor('dockhand', 170, 176);
        this.at(1900, () => { man.c.scaleY *= 1; this.face(man, 0, 3); });
        this.at(1500, () => this.tweens.add({ targets: hook, y: 40, duration: 900, ease: 'Quad.easeIn' }));
      } },
      { sepia: 0.3, ms: 3600, cut: true, draw: () => { R(0, 0, WIDTH, ART_H, 0x2a2420); this.spinIn(this.paper('DOCKWORKER KILLED', 'Union calls it an accident')); } },
      { sepia: 0, ms: 3800, cut: true, draw: () => {
        R(0, 0, WIDTH, ART_H, 0x22222a);
        this.spinIn(this.paper('WAR CLOUDS OVER EUROPE', 'June 1939', true));
      } },

      // ---------- O3: Port Ashby wakes ----------
      { ms: 6000, draw: () => {
        this.sky(0x5a6a88, 0xb8c0c8);
        const gold = this.add.rectangle(0, 0, WIDTH, ART_H, 0xffb040, 0).setOrigin(0); this.art.add(gold);
        this.tweens.add({ targets: gold, alpha: 0.28, duration: 6000 });
        const sun = this.add.circle(360, 120, 20, 0xffe8b0, 0.8); this.art.add(sun);
        this.tweens.add({ targets: sun, y: 100, duration: 6000 });
        R(0, 118, WIDTH, 68, 0xa8b0b8);
        for (let i = 0; i < 12; i++) R(Math.random() * WIDTH, 124 + i * 5, 30 + Math.random() * 40, 1, 0xd0d8dc, 0.6);
        const ship = this.add.container(-80, 118);
        ship.add([this.add.rectangle(0, -10, 90, 10, 0x2a2a30).setOrigin(0), this.add.rectangle(64, -22, 16, 12, 0x2a2a30).setOrigin(0), this.add.rectangle(70, -32, 4, 10, 0x2a2a30).setOrigin(0)]);
        this.art.add(ship);
        this.tweens.add({ targets: ship, x: 140, duration: 9000 });
        this.at(700, () => audio.horn());
        this.bird(60, 6000, 600, 0xe8e8e8); this.bird(46, 7000, 1800, 0xe8e8e8);
        [1600, 3200, 4300].forEach((t) => this.at(t, () => audio.gull()));
        this.shot(240, 93, 1);
      } },
      { ms: 9000, draw: () => {
        // a slow pan right; four layers move at four speeds; the city rises out of the mist
        this.sky(0x9aa8c0, 0xf0c890);
        const L = (speed: number): Phaser.GameObjects.Container => {
          const c = this.add.container(0, 0); this.art.add(c);
          this.tweens.add({ targets: c, x: -speed, duration: 9000, ease: 'Sine.easeInOut' });
          return c;
        };
        const far = L(20), mid = L(60), near = L(130), front = L(220);
        const add = (c: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number, col: number): void => { c.add(this.add.rectangle(x, y, w, h, col).setOrigin(0)); };
        for (let x = 0; x < 560; x += 26) add(far, x, 100 - ((x * 7) % 30), 22, 60, 0xa8a0a8);
        // the grain elevator at the docks
        add(mid, 40, 50, 60, 90, 0x7a6a68); for (let i = 0; i < 4; i++) add(mid, 44 + i * 14, 30, 10, 24, 0x7a6a68);
        // the bell tower of Little Calabria
        add(mid, 230, 36, 18, 100, 0x8a6a58); mid.add(this.add.triangle(239, 36, 0, 0, 9, -16, 18, 0, 0x6a4a40).setOrigin(0.5, 1));
        // the Flats: smokestacks
        for (let i = 0; i < 3; i++) add(mid, 380 + i * 22, 40, 8, 100, 0x5a4a48);
        this.smokeFrom(() => [mid.x + 384, 38], 500, 0xb0a8a8);
        this.smokeFrom(() => [mid.x + 428, 38], 620, 0xb0a8a8);
        // City Hall's green dome at Lakeshore
        add(near, 420, 80, 90, 70, 0xd8d0c0); near.add(this.add.circle(465, 80, 26, 0x5a9a7a)); add(near, 420, 76, 90, 6, 0xc8c0b0);
        for (let x = -20; x < 760; x += 34) add(near, x, 140 - ((x * 11) % 26), 30, 50, 0x6a5a5a);
        for (let x = -20; x < 900; x += 44) add(front, x, 160 - ((x * 5) % 14), 40, 30, 0x3a3038);
        const mist = this.add.rectangle(0, 60, WIDTH, 126, 0xe8e0e0, 0.6).setOrigin(0); this.art.add(mist);
        this.tweens.add({ targets: mist, alpha: 0, duration: 6000 });
        this.bird(40, 8000, 2000, 0xe8e8e8);
        this.shot(240, 93, 1);
      } },
      { ms: 7000, draw: () => {
        // street level, Brick Row: the milk cart, the newsboy, laundry lines, a streetcar bell
        this.sky(0xc8b898, 0xe8d8b0);
        R(0, 20, 170, 150, 0x7a3a2c); R(310, 20, 170, 150, 0x6a3428);
        for (let i = 0; i < 6; i++) { R(20 + (i % 3) * 50, 40 + Math.floor(i / 3) * 50, 24, 30, 0x3a3a48); R(330 + (i % 3) * 50, 40 + Math.floor(i / 3) * 50, 24, 30, 0x3a3a48); }
        const line = this.add.graphics().lineStyle(1, 0x3a3a3a).lineBetween(170, 50, 310, 56); this.art.add(line);
        [0xe8e8e0, 0xc84040, 0x6a8ac8, 0xe8e8e0].forEach((c, i) => {
          const cl = this.add.rectangle(190 + i * 30, 52 + i * 1.2, 14, 18, c).setOrigin(0.5, 0); this.art.add(cl);
          this.tweens.add({ targets: cl, angle: { from: -6, to: 6 }, duration: 900 + i * 120, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        });
        R(0, 170, WIDTH, 16, 0x5a5a5a);
        const tram = this.add.container(520, 150);
        tram.add([this.add.rectangle(0, 0, 120, 30, 0xc8a040).setOrigin(0), this.add.rectangle(0, 8, 120, 10, 0xe8d8a8).setOrigin(0)]);
        this.art.add(tram);
        this.at(500, () => audio.ding());
        this.tweens.add({ targets: tram, x: -140, duration: 6000, delay: 400 });
        const cart = this.add.container(-60, 178);
        cart.add([this.add.rectangle(0, -26, 44, 20, 0xf0f0e8).setOrigin(0), this.add.circle(10, -4, 5, 0x2a2a2a), this.add.circle(34, -4, 5, 0x2a2a2a)]);
        cart.add(txt(this, 4, -22, 'MILK', 0x3a6aa8));
        this.art.add(cart);
        this.tweens.add({ targets: cart, x: 200, duration: 6500 });
        const boy = this.actor('joey', 400, 180, { face: -1, scale: 0.75 });
        void boy;
        R(380, 166, 22, 12, 0xe8dcc0);
        this.shot(240, 110, 1);
      } },
      { ms: 8000, draw: () => {
        // Little Calabria: a man unlocks the Olive Branch; the sign lights; inside, Gus Morrow with his paper
        this.sky(0xd8c8a0, 0xf0e0c0);
        R(60, 30, 360, 146, 0x8a5a3a);
        R(110, 80, 160, 80, 0x3a2a20); R(116, 86, 148, 70, 0xc8a070);
        R(300, 80, 50, 96, 0x4a2a18);
        R(140, 130, 60, 6, 0x5a3a22);
        const morrow = this.actor('morrow', 170, 152, { sit: true, scale: 0.7 });
        void morrow;
        R(176, 118, 18, 14, 0xe8e0d0); // the newspaper
        R(150, 126, 4, 4, 0xf0f0f0);   // espresso
        R(186, 86, 3, 70, 0x3a2a20);
        const man = this.actor('patron', 420, 182, { face: -1 });
        this.walk(man, 330, 1600, 200);
        this.at(2000, () => audio.lockTick());
        const glow = this.add.rectangle(240, 50, 232, 22, 0x40ff80, 0).setOrigin(0.5);
        const neon = T(240, 44, 'THE OLIVE BRANCH', 0x70ffa0, 2).setOrigin(0.5, 0).setAlpha(0.1);
        this.art.add(glow);
        [2600, 2800, 2900, 3200].forEach((t, i) => this.at(t, () => { const on = i % 2 === 0 || i === 3; neon.setAlpha(on ? 1 : 0.1); glow.setFillStyle(0x40ff80, on ? 0.16 : 0); audio.click(); }));
        this.at(3600, () => this.shot(180, 114, 3, 3200));
        this.at(600, () => this.typed(12, TOP + 6, 'Port Ashby. June 1939.', 0xffb347));
        this.shot(240, 100, 1.05);
      } },

      // ---------- O4: three men ----------
      { theme: 'swing', ms: 8200, draw: () => {
        // the kid: down the pier dodging crates, into a green Packard that isn't his
        this.sky(0x8ab0d0, 0xd0e0e8);
        R(0, 120, WIDTH, 66, 0x2a5a7a);
        R(0, 150, WIDTH, 36, 0x7a5a3a); for (let x = 0; x < WIDTH; x += 16) R(x, 150, 1, 36, 0x5a3a22);
        [120, 200].forEach((x) => { R(x, 126, 22, 24, 0x9a7040); R(x, 126, 22, 2, 0x6a4a28); });
        const car = this.packard(380, 176);
        const mo = this.actor('mo', 20, 176);
        this.walk(mo, 330, 3200, 200);
        [1200, 1900].forEach((t) => this.at(t, () => this.tweens.add({ targets: mo.c, y: 160, duration: 180, yoyo: true, ease: 'Quad.easeOut' })));
        const match = this.add.rectangle(0, 0, 4, 1, 0xf0e0b0); this.art.add(match);
        this.every(16, () => { match.setPosition(mo.c.x + mo.face * 7, mo.c.y - 38 * (mo.c.scaleY / 2)); });
        this.at(3500, () => { mo.c.setVisible(false); match.setVisible(false); this.inWindow(car, 'mo', -12); });
        this.at(3900, () => { audio.engine(); this.tweens.add({ targets: car, y: 177, duration: 60, yoyo: true, repeat: 14 }); this.smokeFrom(() => [car.x - 48, 168], 260, 0x9a9a9a); });
        this.shot(240, 120, 1);
        this.at(4600, () => this.shot(368, 146, 3.2, 600));
        this.freeze(5800, 'MO ROSSI', 'The Kid');
      } },
      { theme: 'piano', ms: 8200, draw: () => {
        // the bookkeeper: the green lamp, the adding machine, one page copied into a notebook
        R(0, 0, WIDTH, ART_H, 0x1e2420);
        const glow = this.add.circle(250, 96, 90, 0x80e0a0, 0.12); this.art.add(glow);
        R(236, 60, 30, 10, 0x2a6a3a); R(249, 70, 3, 40, 0x8a8a70);
        R(110, 130, 260, 10, 0x4a3020); R(120, 140, 8, 46, 0x3a2418); R(352, 140, 8, 46, 0x3a2418);
        const jul = this.actor('julian', 190, 132, { sit: true });
        R(220, 112, 40, 18, 0x5a5a60); for (let i = 0; i < 6; i++) R(223 + i * 6, 116, 4, 3, 0xd0d0c8);
        R(270, 118, 60, 12, 0xf0e8d0); for (let i = 0; i < 4; i++) R(274, 120 + i * 2.4, 50, 1, 0x8a8070);
        this.every(260, () => { if (Math.random() < 0.8) audio.click(); });
        this.at(2400, () => { this.turn(jul, -1); this.face(jul, 0, 3.2); });
        this.at(3600, () => { this.turn(jul, 1); this.shot(250, 120, 2.6); });
        const book = this.add.rectangle(300, 122, 14, 10, 0x2a2018); book.setAlpha(0); this.art.add(book);
        this.at(3900, () => { book.setAlpha(1); this.tweens.add({ targets: book, x: 196, y: 108, duration: 700, delay: 500, onComplete: () => book.destroy() }); });
        const watch = this.add.circle(200, 112, 4, 0xe8c050).setAlpha(0); this.art.add(watch);
        this.at(5200, () => { watch.setAlpha(1); this.shot(200, 112, 4.2); this.flicker(watch, 0.9, 0.1, 120); });
        this.shot(240, 110, 1.1);
        this.freeze(6300, 'JULIAN PRICE', 'The Brains');
      } },
      { theme: 'blues', ms: 9200, draw: () => {
        // the veteran: the gate slides open, and Dez steps into the sun in the suit he went in wearing
        R(0, 0, WIDTH, ART_H, 0x8a8478);
        for (let y = 0; y < ART_H; y += 12) for (let x = (y / 12) % 2 ? 0 : 20; x < WIDTH; x += 40) R(x, y, 1, 12, 0x6a6458);
        for (let y = 0; y < ART_H; y += 12) R(0, y, WIDTH, 1, 0x6a6458);
        R(140, 10, 200, 176, 0xfff4d0);
        const sun = this.add.rectangle(140, 10, 200, 176, 0xffffff, 0.4).setOrigin(0); this.art.add(sun);
        const gate = this.bars(140, 10, 200, 176, 14, 0x2a2a2e);
        this.at(600, () => audio.buzzer());
        this.at(1300, () => this.tweens.add({ targets: gate, x: 210, duration: 2600, ease: 'Sine.easeInOut' }));
        const dez = this.actor('dez', 240, 150, { scale: 0.6 });
        dez.c.setAlpha(0);
        const bag = this.add.rectangle(10, -18, 8, 10, 0xa88050).setOrigin(0.5, 0); dez.c.add(bag);
        this.at(3600, () => { dez.c.setAlpha(1); this.tweens.add({ targets: dez.c, y: 186, scaleX: 3.2, scaleY: 3.2, duration: 2400, ease: 'Sine.easeOut' }); });
        this.every(500, () => { if (dez.c.alpha > 0 && dez.c.scaleY < 3.1) audio.footstep(); });
        this.shot(240, 93, 1);
        this.at(6300, () => { this.shot(240, 60, 2.2, 600); this.tweens.add({ targets: dez.c, angle: -4, duration: 600 }); });
        this.freeze(7300, 'DEZ CARTER', 'The Veteran');
      } },

      // ---------- O5: the debt ----------
      { ms: 16500, draw: () => {
        this.sky(0x9ac0e0, 0xe8d8b0);
        R(0, 120, WIDTH, 66, 0xc8a878);
        R(0, 150, WIDTH, 16, 0xa88a60);
        R(16, 92, 60, 28, 0x6a645a); for (let i = 0; i < 5; i++) R(20 + i * 12, 84, 6, 10, 0x6a645a);   // the prison, behind
        for (let i = 0; i < 6; i++) R(400 + i * 12, 104 - (i % 3) * 6, 10, 16 + (i % 3) * 6, 0x8a8a9a);    // the city, far off
        this.smokeFrom(() => [430, 96], 700, 0xa8a0a0);
        const dez = this.actor('dez', 120, 164, { scale: 0.7 });
        this.walk(dez, 220, 3400, 200);
        const car = this.packard(-80, 166);
        car.setScale(0.8);
        this.at(2400, () => audio.carHorn());
        this.at(2800, () => { this.tweens.add({ targets: car, x: 330, duration: 900, ease: 'Cubic.easeOut' }); audio.skid(); this.at(700, () => this.dust(310, 160, 18)); });
        this.at(3700, () => this.inWindow(car, 'mo', 6));
        this.shot(240, 120, 1);
        this.at(3900, () => this.shot(280, 140, 2.2));
        this.at(7500, () => this.shot(220, 116, 3.2));
        this.at(8100, () => this.turn(dez, -1));
        this.at(9300, () => this.turn(dez, 1));
        this.walk(dez, 318, 900, 11200);
        this.at(12100, () => { dez.c.setVisible(false); audio.footstep(); });
        this.at(12500, () => { this.shot(240, 110, 1); audio.engine(); this.tweens.add({ targets: car, x: 520, duration: 4000, ease: 'Quad.easeIn' }); this.smokeFrom(() => [car.x - 40, 158], 200, 0xc8a878); });
      }, lines: [
        { at: 4200, who: 'MO', text: 'Need a ride, Mr. Carter? Mr. Morrow sends his regards.', hold: 3200 },
        { at: 10200, who: 'DEZ', text: 'Course he does.' },
      ] },
      { ms: 8200, cut: true, draw: () => {
        R(0, 0, WIDTH, ART_H, 0x000000);
        this.at(600, () => this.typed(-1, TOP + 70, 'Everybody in this city owes somebody.', 0xe8dcc0, 1, 55));
        this.at(3900, () => this.typed(-1, TOP + 90, 'The trick is living long enough to pay.', 0xe8dcc0, 1, 55));
      } },
    ];
  }

  // ---------- O6: the title ----------
  private async titleCard(): Promise<void> {
    this.clearPanel();
    this.frame();
    this.setSepia(0);
    audio.playTheme('brothers');
    audio.rain(true);
    const cam = this.cameras.main;
    cam.fadeIn(800);
    const R = (x: number, y: number, w: number, h: number, c: number, a = 1): Phaser.GameObjects.Rectangle => this.rect(x, y, w, h, c, a);
    this.sky(0x0a0a18, 0x1a1428);
    const g = this.add.graphics(); this.art.add(g); this.skyline(g, 140, 0x15121e);
    R(0, 140, WIDTH, 46, 0x18161e);
    // neon and its reflection in the wet street
    [[60, 0xd8343a], [380, 0x40c0ff], [430, 0xffb347]].forEach(([x, c]) => {
      const n = R(x, 90, 26, 6, c); const r = R(x, 150, 26, 18, c, 0.18);
      this.flicker(n, 0.9, 0.1, 110); this.flicker(r, 0.18, 0.06, 140);
    });
    // the streetlamp and three men under it, rim-lit
    R(238, 60, 3, 120, 0x0a0a0a); R(228, 56, 22, 6, 0x0a0a0a);
    const cone = this.add.triangle(239, 62, 0, 0, -50, 118, 50, 118, 0xffa040, 0.14).setOrigin(0.5, 0); this.art.add(cone);
    this.flicker(cone, 0.14, 0.03, 160);
    (['julian', 'dez', 'mo'] as const).forEach((id, i) => {
      const x = 180 + i * 60;
      const rim = this.add.sprite(x + (i - 1) * 1.5 - 1, 180, 'char_' + id, 0).setScale(2).setOrigin(0.5, 1).setTintFill(0xff9a3a);
      const body = this.add.sprite(x, 181, 'char_' + id, 0).setScale(2).setOrigin(0.5, 1).setTintFill(0x0c0a10);
      this.art.add([rim, body]);
    });
    this.rain(2);
    this.shot(240, 110, 1.4);
    this.shot(240, 93, 1, 2600);
    await this.wait(2600);
    if (this.done) return;
    const logo = this.add.container(WIDTH / 2, TOP + 50);
    const a = txt(this, 0, 0, 'BRICK', 0xffc850, 4).setOrigin(1, 0.5);
    const b = txt(this, 8, 0, 'ROW', 0xd8343a, 4).setOrigin(0, 0.5);
    logo.add([a, b]);
    a.setX(-4); b.setX(8);
    logo.setX(WIDTH / 2 - (b.width - a.width) / 2 + 2);
    logo.setScale(3).setAlpha(0);
    this.layer.add(logo);
    this.tweens.add({ targets: logo, scale: 1, alpha: 1, duration: 260, ease: 'Quad.easeIn', onComplete: () => { audio.stamp(); cam.shake(200, 0.01); } });
    await this.wait(700);
    const rule = this.add.rectangle(WIDTH / 2, TOP + 72, 220, 2, 0xd8343a).setScale(0, 1); this.layer.add(rule);
    this.tweens.add({ targets: rule, scaleX: 1, duration: 500 });
    const sub = txt(this, WIDTH / 2, TOP + 80, 'PORT ASHBY  -  1939', 0xffb347).setOrigin(0.5, 0).setAlpha(0); this.layer.add(sub);
    this.tweens.add({ targets: sub, alpha: 1, duration: 800 });
    await this.wait(1800);
    if (this.done) return;
    const press = txt(this, WIDTH / 2, SUB_Y + 18, 'PRESS START', 0xe8dcc0).setOrigin(0.5, 0).setAlpha(0); this.layer.add(press);
    this.tweens.add({ targets: press, alpha: 1, duration: 900, onComplete: () => this.tweens.add({ targets: press, alpha: 0.3, duration: 700, yoyo: true, repeat: -1 }) });
    await this.click();
    this.finish();
  }
}
